// Household ledger actions (Firefly III-inspired model, rebuilt for Space).
//
// Accounting rules enforced here, server-side:
//  - Statistics key off `type` only ('expense' | 'income' | 'transfer').
//    Amounts are integer cents; a refund is a NEGATIVE expense in the
//    original category/subcategory so it nets against the purchase and
//    never pollutes income. Income and transfers stay positive.
//  - Only status='confirmed' rows count anywhere. 'pending' rows are the
//    review inbox: chat-parsed entries land there and wait for approval.
//  - Transfers (credit-card repayments, account-to-account moves) adjust
//    account balances but never count as spending/income and never appear
//    on the Sankey expense side.
//  - Charge/credit accounts: a charge is an expense on the day it
//    happens (it counts in that month and against the budget); paying
//    the statement later is a transfer into the account, never a
//    second expense. "This month's spending", "amount due" (latest
//    statement minus payments since) and "total owed" (account
//    balance) are three different numbers, computed live from
//    confirmed rows only. This code never pays a bill for the user.
//  - Categories come from the fixed taxonomy in constants.ts.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, asc, desc, eq, gte, inArray, like, lt, sql } from "drizzle-orm";
import * as schema from "./schema";
import {
ACCOUNT_KINDS,
ALL_CATEGORIES,
CATEGORY_SEED,
DOMAIN_SIGNALS,
LEGACY_CATEGORY_DISPLAY_NAMES,
NEW_CATEGORY_AMOUNT_THRESHOLD_CENTS,
NEW_CATEGORY_COLORS,
NEW_CATEGORY_MIN_OCCURRENCES,
SUBCATEGORIES,
TAX_SUBCATEGORY,
TRANSFER_CATEGORY,
TX_TYPES,
categoriesForType,
classifyLineItem,
isAssetKind,
isLegacyDiningSubcategory,
keywordCategorySuggestion,
specificContentSuggestion,
suggestDiningSubcategory,
suggestSubcategory,
type AccountKind,
type DomainSignal,
type TxType
} from "./constants";

// ---------- precise query invalidation ----------
//
// Mutations name exactly the client query keys they affect instead of
// invalidating the whole query client. Keys are prefixes: ["overview"]
// covers ["overview", month], ["flow"] every flow filter combination.
const TX_QUERY_KEYS = [
  ["pending"],
  ["recentConfirmed"],
  ["overview"],
  ["incomeTx"],
  ["flow"],
  ["merchantSummary"],
  ["categoryDetail"],
  ["spotlightSearch"],
  ["netWorth"],
  ["payables"],
  ["categories"],
  ["categoryProposals"],
] as const;
const BUDGET_QUERY_KEYS = [["overview"]] as const;
const ACCOUNT_QUERY_KEYS = [["netWorth"], ["payables"], ["flow"]] as const;
const TAXONOMY_QUERY_KEYS = [
  ["categories"],
  ["pending"],
  ["recentConfirmed"],
  ["overview"],
  ["incomeTx"],
  ["flow"],
  ["merchantSummary"],
  ["categoryDetail"],
  ["categoryProposals"],
] as const;
const RULE_QUERY_KEYS = [["myRules"]] as const;
const PROPOSAL_QUERY_KEYS = [["categoryProposals"]] as const;

// ---------- shared shapes ----------

const lineItem = z.object({
  name: z.string().min(1).max(120),
  subcategory: z.string().max(40).default(""),
  quantity: z.number().positive().max(100000).optional(),
  unitPriceCents: z.number().int().nonnegative().max(100_000_000_00).optional(),
  // Negative line items are refund/discount legs of a negative expense.
  amountCents: z
    .number()
    .int()
    .min(-100_000_000_00)
    .max(100_000_000_00),
});
type LineItem = z.infer<typeof lineItem>;

const txOut = z.object({
  id: z.number(),
  type: z.enum(TX_TYPES),
  amountCents: z.number(),
  category: z.string(),
  subcategory: z.string(),
  lineItems: z.array(lineItem),
  merchant: z.string(),
  note: z.string(),
  accountId: z.number().nullable(),
  toAccountId: z.number().nullable(),
  date: z.string(),
  postedDate: z.string().nullable(),
  time: z.string().nullable(),
  status: z.enum(["pending", "confirmed"]),
  source: z.string(),
  suggestionConfidence: z.string(),
  suggestionNote: z.string(),
  proposedCategory: z.string().nullable(),
  proposedSubcategory: z.string().nullable(),
  /** Optimistic-concurrency fingerprint of the fields a batch
   * approval confirms; echoed back by approve-all. */
  version: z.string(),
});
type TxOut = z.infer<typeof txOut>;

const statementOut = z.object({
  id: z.number(),
  accountId: z.number(),
  statementDate: z.string(),
  dueDate: z.string(),
  balanceCents: z.number(),
  minimumDueCents: z.number().nullable(),
});
type StatementOut = z.infer<typeof statementOut>;

const accountOut = z.object({
  id: z.number(),
  name: z.string(),
  kind: z.enum(ACCOUNT_KINDS),
  /** For credit_card/liability this is the total owed (negative =
   * prepaid); for cash/investment it is the balance. */
  balanceCents: z.number(),
  openingDate: z.string().nullable(),
  /** Amount due on the latest statement, after payments since. */
  dueCents: z.number(),
  dueDate: z.string().nullable(),
  overdue: z.boolean(),
  latestStatement: statementOut.nullable(),
});
type AccountOut = z.infer<typeof accountOut>;

const okResponse = z.object({ ok: z.literal(true) });

const monthArg = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])$/, "month must be YYYY-MM");
const dateArg = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD");

function monthRange(month: string): { start: string; end: string } {
  const [y = 1970, m = 1] = month.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
  return { start: `${month}-01`, end: `${next}-01` };
}

type TxRow = typeof schema.transactions.$inferSelect;

function parseLineItems(raw: string): LineItem[] {
  try {
    const parsed: unknown = JSON.parse(raw || "[]");
    if (!Array.isArray(parsed)) return [];
    const result: LineItem[] = [];
    for (const item of parsed) {
      const p = lineItem.safeParse(item);
      if (p.success) result.push(p.data);
    }
    return result;
  } catch {
    return [];
  }
}

/** Fingerprint of everything an approval confirmation covers:
 * amount, classification, detail and accounts. Any edit after the
 * user saw the card changes it, so a stale batch approval conflicts
 * instead of approving a version nobody confirmed. No schema column
 * needed — it is derived from the row itself. */
function txVersion(row: TxRow): string {
  const raw = JSON.stringify([
    row.type, row.amountCents, row.category, row.subcategory ?? "",
    row.lineItems ?? "[]", row.merchant, row.note, row.accountId,
    row.toAccountId, row.date, row.postedDate ?? null, row.time,
    row.proposedCategory ?? null, row.proposedSubcategory ?? null,
  ]);
  let h = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

function toTxOut(row: TxRow): TxOut {
  return {
    id: row.id,
    type: row.type,
    amountCents: row.amountCents,
    category: row.category,
    subcategory: row.subcategory ?? "",
    lineItems: parseLineItems(row.lineItems ?? "[]"),
    merchant: row.merchant,
    note: row.note,
    accountId: row.accountId,
    toAccountId: row.toAccountId,
    date: row.date,
    postedDate: row.postedDate ?? null,
    time: row.time,
    status: row.status,
    source: row.source,
    suggestionConfidence: row.suggestionConfidence ?? "",
    suggestionNote: row.suggestionNote ?? "",
    proposedCategory: row.proposedCategory ?? null,
    proposedSubcategory: row.proposedSubcategory ?? null,
    version: txVersion(row),
  };
}

/** The one search predicate shared by listTransactions, listFlow and
 * the Spotlight searchTransactions: merchant, note, subcategory,
 * line-item names, and the category under both its canonical key and
 * its Chinese display name ("groceries" and "买菜" find the same rows)
 * even though only the Chinese name is ever displayed. `q` is already
 * trimmed and lowercased, and non-empty. */
function matchesSearchQuery(
  row: TxRow,
  q: string,
  displayByName: Map<string, string>,
): boolean {
  return (
    row.merchant.toLowerCase().includes(q) ||
    row.note.toLowerCase().includes(q) ||
    row.category.toLowerCase().includes(q) ||
    (displayByName.get(row.category) ?? "").toLowerCase().includes(q) ||
    (CATEGORY_SEED[row.category]?.displayName ?? "")
      .toLowerCase()
      .includes(q) ||
    (row.subcategory ?? "").toLowerCase().includes(q) ||
    parseLineItems(row.lineItems ?? "[]").some((i) =>
      i.name.toLowerCase().includes(q),
    )
  );
}

async function searchDisplayByName(
  ctx: Ctx,
  q: string,
): Promise<Map<string, string>> {
  if (!q) return new Map();
  return new Map(
    (await loadTaxonomy(ctx)).categories.map((c) => [c.name, c.displayName]),
  );
}

/** Signed balance effect of one confirmed transaction on one account. */
function balanceDelta(
  tx: Pick<TxRow, "type" | "amountCents" | "accountId" | "toAccountId">,
  accountId: number,
  kind: AccountKind,
): number {
  const asset = isAssetKind(kind);
  if (tx.type === "expense" && tx.accountId === accountId) {
    // Spending from cash lowers it; charging a card raises what is owed.
    return asset ? -tx.amountCents : tx.amountCents;
  }
  if (tx.type === "income" && tx.accountId === accountId) {
    return asset ? tx.amountCents : -tx.amountCents;
  }
  if (tx.type === "transfer") {
    // Historical same-account rows (rejected at write time now) move
    // nothing; never let one silently shrink the balance.
    if (tx.accountId !== null && tx.accountId === tx.toAccountId) return 0;
    if (tx.accountId === accountId) {
      // Money leaves this account: cash drops; drawing on a card
      // (cash advance) raises what is owed.
      return asset ? -tx.amountCents : tx.amountCents;
    }
    if (tx.toAccountId === accountId) {
      // Money arrives: cash rises; a card/liability balance falls when repaid.
      return asset ? tx.amountCents : -tx.amountCents;
    }
  }
  return 0;
}

/** Local calendar day, YYYY-MM-DD (for overdue checks). */
function todayStr(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The day a transaction moves its account: when it posted, else the
 * day it happened. Statistics always use `date` instead. */
function effectiveDate(tx: Pick<TxRow, "date" | "postedDate">): string {
  return tx.postedDate ?? tx.date;
}

type StatementRow = typeof schema.statements.$inferSelect;

function toStatementOut(row: StatementRow): StatementOut {
  return {
    id: row.id,
    accountId: row.accountId,
    statementDate: row.statementDate,
    dueDate: row.dueDate,
    balanceCents: row.balanceCents,
    minimumDueCents: row.minimumDueCents ?? null,
  };
}

/**
 * Every active account with its live balance and amount due.
 * Balance = opening balance + confirmed transactions; when the
 * account has an openingDate, only transactions effective after that
 * day count (the opening balance already includes everything up to
 * it). Accounts without an openingDate — all accounts created before
 * payable tracking existed — count every confirmed transaction,
 * exactly as before, so an upgraded ledger's net worth does not move.
 * Amount due comes from the latest statement only (a newer statement
 * already includes any unpaid remainder): statement balance (or the
 * minimum due when set) minus confirmed payments posted after the
 * statement date, plus payments that bounced back out, floored at 0.
 * Pending rows count nowhere.
 */
async function loadAccountsWithBalances(ctx: Ctx): Promise<AccountOut[]> {
  const db = ctx.db<typeof schema>();
  const accountRows = await db
    .select()
    .from(schema.accounts)
    .where(eq(schema.accounts.archived, 0))
    .orderBy(asc(schema.accounts.id));
  const confirmed = await db
    .select()
    .from(schema.transactions)
    .where(eq(schema.transactions.status, "confirmed"));
  const statementRows = await db
    .select()
    .from(schema.statements)
    .orderBy(asc(schema.statements.statementDate), asc(schema.statements.id));
  const latestByAccount = new Map<number, StatementRow>();
  for (const s of statementRows) latestByAccount.set(s.accountId, s);
  const today = todayStr();
  return accountRows.map((a) => {
    let balance = a.openingBalanceCents;
    for (const tx of confirmed) {
      if (a.openingDate && effectiveDate(tx) <= a.openingDate) continue;
      balance += balanceDelta(tx, a.id, a.kind);
    }
    const latest = latestByAccount.get(a.id) ?? null;
    let dueCents = 0;
    if (latest) {
      let due = latest.minimumDueCents ?? latest.balanceCents;
      for (const tx of confirmed) {
        if (tx.type !== "transfer") continue;
        if (effectiveDate(tx) <= latest.statementDate) continue;
        if (tx.accountId !== null && tx.accountId === tx.toAccountId) continue;
        if (tx.toAccountId === a.id) due -= tx.amountCents;
        else if (tx.accountId === a.id) due += tx.amountCents;
      }
      dueCents = Math.max(0, due);
    }
    return {
      id: a.id,
      name: a.name,
      kind: a.kind,
      balanceCents: balance,
      openingDate: a.openingDate ?? null,
      dueCents,
      dueDate: latest?.dueDate ?? null,
      overdue: dueCents > 0 && latest !== null && latest.dueDate < today,
      latestStatement: latest ? toStatementOut(latest) : null,
    };
  });
}

/**
 * Both ends of a transfer (and any account a transaction names) must
 * be real accounts. Approving a payment into a nonexistent account
 * would silently drop the money from every balance.
 */
async function assertAccountsExist(
  ctx: Ctx,
  ids: (number | null | undefined)[],
): Promise<void> {
  const wanted = [...new Set(ids.filter((i): i is number => i != null))];
  if (wanted.length === 0) return;
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select({ id: schema.accounts.id })
    .from(schema.accounts)
    .where(inArray(schema.accounts.id, wanted));
  const found = new Set(rows.map((r) => r.id));
  for (const id of wanted) {
    if (!found.has(id)) throw new Error(`Account ${id} does not exist`);
  }
}

/**
 * The one transfer rule, applied on every write path (submit, add,
 * edit of the merged row, re-attach, single and batch approval):
 * a transfer needs a real destination, and a named source must
 * differ from it. A null source stays allowed — money arriving from
 * outside the tracked accounts. Non-transfers just need any named
 * account to exist.
 */
async function assertTransferValid(
  ctx: Ctx,
  tx: { type: TxType; accountId: number | null; toAccountId: number | null },
): Promise<void> {
  if (tx.type === "transfer") {
    if (!tx.toAccountId) {
      throw new Error("A transfer needs a destination account");
    }
    if (tx.accountId !== null && tx.accountId === tx.toAccountId) {
      throw new Error(
        "A transfer cannot go from an account to itself",
      );
    }
  }
  await assertAccountsExist(ctx, [tx.accountId, tx.toAccountId]);
}

async function getSetting(
  ctx: Ctx,
  key: string,
): Promise<string | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.settings)
    .where(eq(schema.settings.key, key))
    .limit(1);
  return rows[0]?.value ?? null;
}

async function setSetting(ctx: Ctx, key: string, value: string | null) {
  const db = ctx.db<typeof schema>();
  if (value === null) {
    await db.delete(schema.settings).where(eq(schema.settings.key, key));
    return;
  }
  await db
    .insert(schema.settings)
    .values({ key, value })
    .onConflictDoUpdate({
      target: schema.settings.key,
      set: { value },
    });
}

// ---------- dynamic taxonomy (categories live in the database) ----------

type CategoryRow = typeof schema.categories.$inferSelect;
type RuleRow = typeof schema.classificationRules.$inferSelect;

type TaxonomyData = {
  /** Active categories, in display order. */
  categories: CategoryRow[];
  byName: Map<string, CategoryRow>;
  subsByCategory: Map<string, string[]>;
};

type LearnedRules = {
  merchant: Map<string, RuleRow>;
  keyword: RuleRow[];
  item: Map<string, RuleRow>;
  all: RuleRow[];
};

function normalizeKey(s: string): string {
  return s.trim().toLowerCase();
}

function displayOf(tax: TaxonomyData, category: string): string {
  return tax.byName.get(category)?.displayName ?? category;
}

const DESIGN_REVIEW_TAXONOMY_SETTING = "design_review_taxonomy_v1";

/**
 * One-time taxonomy upgrade for databases seeded before the design-review
 * scheme: inserts Kids & Education (before Uncategorized, shifting
 * later categories down), adds the new subcategories, and unifies
 * Shopping's children's-clothing subcategory as 儿童服饰 (renaming /
 * merging 儿童服装 and migrating every transaction reference).
 * Existing categories — including 酒水 and user-created ones — are
 * never removed or demoted. A settings flag makes this run once, so
 * a subcategory the user later deletes is not resurrected.
 */
async function ensureDesignReviewTaxonomy(ctx: Ctx): Promise<void> {
  if ((await getSetting(ctx, DESIGN_REVIEW_TAXONOMY_SETTING)) === "1") return;
  const db = ctx.db<typeof schema>();
  const cats = await db.select().from(schema.categories);
  const kids = cats.find((c) => c.name === "Kids & Education");
  if (!kids) {
    const uncategorized = cats.find((c) => c.name === "Uncategorized");
    const targetSort =
      uncategorized?.sort ??
      cats.reduce((m, c) => Math.max(m, c.sort), -1) + 1;
    for (const c of cats) {
      if (c.sort >= targetSort) {
        await db
          .update(schema.categories)
          .set({ sort: c.sort + 1 })
          .where(eq(schema.categories.id, c.id));
      }
    }
    await db.insert(schema.categories).values({
      name: "Kids & Education",
      displayName: "育儿教育",
      icon: "graduation",
      color: "#5E5CE6",
      sort: targetSort,
      type: "expense",
      isSystem: 1,
    });
  } else if (kids.archived !== 0 || kids.isSystem !== 1 || kids.type !== "expense") {
    await db
      .update(schema.categories)
      .set({ archived: 0, isSystem: 1, type: "expense" })
      .where(eq(schema.categories.id, kids.id));
  }

  const additions: Record<string, readonly string[]> = {
    "Kids & Education": SUBCATEGORIES["Kids & Education"] ?? [],
    Entertainment: ["俱乐部会费", "活动与社交"],
    "Utilities & Subs": ["银行手续费与罚金"],
    Shopping: ["儿童服饰"],
  };

  // Unify 儿童服装 → 儿童服饰 before adding missing subcategories.
  const shoppingSubs = await db
    .select()
    .from(schema.subcategories)
    .where(eq(schema.subcategories.category, "Shopping"));
  const oldClothing = shoppingSubs.find((s) => s.name === "儿童服装");
  const newClothing = shoppingSubs.find((s) => s.name === "儿童服饰");
  if (oldClothing && !newClothing) {
    await db
      .update(schema.subcategories)
      .set({ name: "儿童服饰", isSystem: 1 })
      .where(eq(schema.subcategories.id, oldClothing.id));
    await migrateSubcategory(ctx, "Shopping", "儿童服装", "儿童服饰");
  } else if (oldClothing && newClothing) {
    await migrateSubcategory(ctx, "Shopping", "儿童服装", "儿童服饰");
    await db
      .delete(schema.subcategories)
      .where(eq(schema.subcategories.id, oldClothing.id));
  }

  for (const [category, names] of Object.entries(additions)) {
    const existingSubs = await db
      .select()
      .from(schema.subcategories)
      .where(eq(schema.subcategories.category, category));
    let nextSort =
      existingSubs.reduce((m, s) => Math.max(m, s.sort), -1) + 1;
    const present = new Set(existingSubs.map((s) => s.name));
    for (const name of names) {
      if (present.has(name)) continue;
      await db.insert(schema.subcategories).values({
        category,
        name,
        sort: nextSort++,
        isSystem: 1,
      });
    }
  }

  await setSetting(ctx, DESIGN_REVIEW_TAXONOMY_SETTING, "1");
}

const ZH_DISPLAY_NAMES_SETTING = "zh_display_names_v1";

/** One-time display-name upgrade: base categories still carrying a
 * legacy bilingual seed name ("买菜 Groceries", "Kids & Education", …)
 * move to the pure-Chinese display name. Only exact legacy seed values
 * are touched — a display name the user chose is never overwritten —
 * and canonical keys / transactions do not change. The English key
 * stays searchable as an alias in listFlow / listTransactions. */
async function ensureZhDisplayNames(ctx: Ctx): Promise<void> {
  if ((await getSetting(ctx, ZH_DISPLAY_NAMES_SETTING)) === "1") return;
  const db = ctx.db<typeof schema>();
  const cats = await db.select().from(schema.categories);
  for (const c of cats) {
    const legacy = LEGACY_CATEGORY_DISPLAY_NAMES[c.name];
    const seed = CATEGORY_SEED[c.name];
    if (!legacy || !seed) continue;
    if (!legacy.includes(c.displayName)) continue;
    await db
      .update(schema.categories)
      .set({ displayName: seed.displayName })
      .where(eq(schema.categories.id, c.id));
  }
  await setSetting(ctx, ZH_DISPLAY_NAMES_SETTING, "1");
}

const DINING_MEAL_TAXONOMY_SETTING = "dining_meal_taxonomy_v1";

/**
 * One-time taxonomy upgrade for the meal scheme (owner, 2026-12-20):
 * Dining's selectable subcategories become the meals
 * （早餐/早茶/午餐/晚餐/夜宵/下午茶/咖啡奶茶/孩子午餐） and the abolished
 * kind buckets （正餐/快餐/小吃甜点/外卖） leave the picker; Shopping
 * gains 甜品 (sweets bought as goods). Transactions are NOT
 * touched here — a historical row still carrying 正餐 keeps bucketing
 * under its stored value until a meal is assigned (the dated
 * migration action moves the rows the owner named). Learned rules that
 * point at an abolished Dining bucket lose just the subcategory, so
 * they can never suggest a kind again; item rules for abolished
 * buckets are dropped outright. A settings flag makes this run once,
 * so a meal subcategory the user later deletes is not resurrected.
 */
async function ensureDiningMealTaxonomy(ctx: Ctx): Promise<void> {
  if ((await getSetting(ctx, DINING_MEAL_TAXONOMY_SETTING)) === "1") return;
  const db = ctx.db<typeof schema>();
  const diningSubs = await db
    .select()
    .from(schema.subcategories)
    .where(eq(schema.subcategories.category, "Dining"));
  for (const s of diningSubs) {
    if (isLegacyDiningSubcategory("Dining", s.name)) {
      await db
        .delete(schema.subcategories)
        .where(eq(schema.subcategories.id, s.id));
    }
  }
  const mealSubs = SUBCATEGORIES["Dining"] ?? [];
  for (let i = 0; i < mealSubs.length; i++) {
    const name = mealSubs[i] ?? "";
    const existing = diningSubs.find((s) => s.name === name);
    if (existing) {
      if (existing.sort !== i || existing.isSystem !== 1) {
        await db
          .update(schema.subcategories)
          .set({ sort: i, isSystem: 1 })
          .where(eq(schema.subcategories.id, existing.id));
      }
    } else {
      await db.insert(schema.subcategories).values({
        category: "Dining",
        name,
        sort: i,
        isSystem: 1,
      });
    }
  }
  const shoppingSubs = await db
    .select()
    .from(schema.subcategories)
    .where(eq(schema.subcategories.category, "Shopping"));
  if (!shoppingSubs.some((s) => s.name === "甜品")) {
    await db.insert(schema.subcategories).values({
      category: "Shopping",
      name: "甜品",
      sort: shoppingSubs.reduce((m, s) => Math.max(m, s.sort), -1) + 1,
      isSystem: 1,
    });
  }
  const diningRules = await db
    .select()
    .from(schema.classificationRules)
    .where(eq(schema.classificationRules.category, "Dining"));
  for (const r of diningRules) {
    if (!isLegacyDiningSubcategory("Dining", r.subcategory)) continue;
    if (r.kind === "item") {
      await db
        .delete(schema.classificationRules)
        .where(eq(schema.classificationRules.id, r.id));
    } else {
      await db
        .update(schema.classificationRules)
        .set({ subcategory: "" })
        .where(eq(schema.classificationRules.id, r.id));
    }
  }
  await setSetting(ctx, DINING_MEAL_TAXONOMY_SETTING, "1");
}

/** Seeds the 15 base categories + their subcategories from constants.ts
 * the first time the taxonomy is read, and upgrades older databases to
 * the design-review taxonomy. Existing transactions keep their category
 * strings — the seed uses exactly those names. */
async function ensureTaxonomySeeded(ctx: Ctx): Promise<void> {
  const db = ctx.db<typeof schema>();
  const existing = await db
    .select({ n: sql<number>`count(*)` })
    .from(schema.categories);
  if ((existing[0]?.n ?? 0) > 0) {
    await ensureDesignReviewTaxonomy(ctx);
    await ensureZhDisplayNames(ctx);
    await ensureDiningMealTaxonomy(ctx);
    return;
  }
  let sort = 0;
  for (const type of TX_TYPES) {
    for (const name of categoriesForType(type)) {
      const meta = CATEGORY_SEED[name] ?? {
        displayName: name,
        icon: "tag",
        color: "#8E8E93",
      };
      await db.insert(schema.categories).values({
        name,
        displayName: meta.displayName,
        icon: meta.icon,
        color: meta.color,
        sort: sort++,
        type,
        isSystem: 1,
      });
      let subSort = 0;
      for (const sub of SUBCATEGORIES[name] ?? []) {
        await db.insert(schema.subcategories).values({
          category: name,
          name: sub,
          sort: subSort++,
          isSystem: 1,
        });
      }
    }
  }
  await setSetting(ctx, DESIGN_REVIEW_TAXONOMY_SETTING, "1");
  await setSetting(ctx, ZH_DISPLAY_NAMES_SETTING, "1");
  await setSetting(ctx, DINING_MEAL_TAXONOMY_SETTING, "1");
}

async function loadTaxonomy(ctx: Ctx): Promise<TaxonomyData> {
  await ensureTaxonomySeeded(ctx);
  const db = ctx.db<typeof schema>();
  const cats = await db
    .select()
    .from(schema.categories)
    .where(eq(schema.categories.archived, 0))
    .orderBy(asc(schema.categories.sort), asc(schema.categories.id));
  const subs = await db
    .select()
    .from(schema.subcategories)
    .orderBy(asc(schema.subcategories.sort), asc(schema.subcategories.id));
  const subsByCategory = new Map<string, string[]>();
  for (const s of subs) {
    const list = subsByCategory.get(s.category) ?? [];
    list.push(s.name);
    subsByCategory.set(s.category, list);
  }
  return {
    categories: cats,
    byName: new Map(cats.map((c) => [c.name, c])),
    subsByCategory,
  };
}

function taxCategoriesForType(tax: TaxonomyData, type: TxType): string[] {
  return tax.categories.filter((c) => c.type === type).map((c) => c.name);
}

function taxSubcategories(tax: TaxonomyData, category: string): string[] {
  return tax.subsByCategory.get(category) ?? [];
}

function taxIsValidSubcategory(
  tax: TaxonomyData,
  category: string,
  subcategory: string,
): boolean {
  if (subcategory === "") return true;
  return taxSubcategories(tax, category).includes(subcategory);
}

function taxIsValidLineItemSubcategory(
  tax: TaxonomyData,
  category: string,
  subcategory: string,
): boolean {
  if (subcategory === TAX_SUBCATEGORY) return true;
  // A historical Dining receipt may still carry an abolished kind
  // bucket on its lines; keeping that stored value is always valid,
  // it just is not offered or suggested for anything new.
  if (isLegacyDiningSubcategory(category, subcategory)) return true;
  return taxIsValidSubcategory(tax, category, subcategory);
}

function assertCategoryForType(
  tax: TaxonomyData,
  type: TxType,
  category: string,
) {
  if (!taxCategoriesForType(tax, type).includes(category)) {
    throw new Error(
      `Category "${category}" is not valid for ${type} transactions`,
    );
  }
}

function assertSubcategory(
  tax: TaxonomyData,
  category: string,
  subcategory: string,
  opts?: { allowLegacyDining?: boolean },
) {
  if (
    opts?.allowLegacyDining &&
    isLegacyDiningSubcategory(category, subcategory)
  ) {
    return;
  }
  if (!taxIsValidSubcategory(tax, category, subcategory)) {
    throw new Error(
      `Subcategory "${subcategory}" is not valid for category "${category}"`,
    );
  }
}

async function loadRules(ctx: Ctx): Promise<LearnedRules> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.classificationRules)
    .orderBy(asc(schema.classificationRules.id));
  const merchant = new Map<string, RuleRow>();
  const item = new Map<string, RuleRow>();
  const keyword: RuleRow[] = [];
  for (const r of rows) {
    if (r.kind === "merchant") merchant.set(r.pattern, r);
    else if (r.kind === "item") item.set(r.pattern, r);
    else keyword.push(r);
  }
  return { merchant, keyword, item, all: rows };
}

/**
 * Records (or updates) one of "my rules". A correction the user made by
 * hand outranks a rule learned from an approval: an approval never
 * overwrites a correction.
 */
async function learnRule(
  ctx: Ctx,
  kind: "merchant" | "keyword" | "item",
  pattern: string,
  category: string,
  subcategory: string,
  source: "correction" | "approval",
): Promise<void> {
  const p = normalizeKey(pattern);
  if (!p || !category || category === "Uncategorized") return;
  // A transfer (e.g. paying a club/card statement) must never teach a
  // merchant rule: the same merchant's next real purchase would then
  // be suggested the transfer category and rejected as the wrong type.
  if (category === TRANSFER_CATEGORY) return;
  const db = ctx.db<typeof schema>();
  const existing = await db
    .select()
    .from(schema.classificationRules)
    .where(
      and(
        eq(schema.classificationRules.kind, kind),
        eq(schema.classificationRules.pattern, p),
      ),
    )
    .limit(1);
  const row = existing[0];
  if (row) {
    if (row.source === "correction" && source !== "correction") return;
    if (row.category === category && row.subcategory === subcategory) return;
    await db
      .update(schema.classificationRules)
      .set({ category, subcategory, source })
      .where(eq(schema.classificationRules.id, row.id));
  } else {
    await db
      .insert(schema.classificationRules)
      .values({ kind, pattern: p, category, subcategory, source });
  }
}

/**
 * Multi-purpose merchants must not be learned as a blanket merchant
 * rule: A club merchant spans lessons, dues, dining and clothing, and
 * Costco spans groceries and the food court. Their entries classify
 * by content (design-review rules / note) every time.
 */
function shouldLearnMerchantRule(merchant: string): boolean {
  const key = normalizeKey(merchant);
  return key !== "" && !key.includes("club") && !key.includes("costco");
}

function colorForName(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return (
    NEW_CATEGORY_COLORS[Math.abs(h) % NEW_CATEGORY_COLORS.length] ??
    "#8E8E93"
  );
}

async function ensureCategoryExists(
  ctx: Ctx,
  tax: TaxonomyData,
  name: string,
  opts?: { icon?: string; color?: string; type?: TxType },
): Promise<void> {
  if (tax.byName.has(name)) return;
  const db = ctx.db<typeof schema>();
  const maxSort = tax.categories.reduce((m, c) => Math.max(m, c.sort), 0);
  await db.insert(schema.categories).values({
    name,
    displayName: name,
    icon: opts?.icon ?? "tag",
    color: opts?.color ?? colorForName(name),
    sort: maxSort + 1,
    type: opts?.type ?? "expense",
    isSystem: 0,
  });
}

async function ensureSubcategoryExists(
  ctx: Ctx,
  tax: TaxonomyData,
  category: string,
  name: string,
): Promise<void> {
  if (!name || taxSubcategories(tax, category).includes(name)) return;
  const db = ctx.db<typeof schema>();
  const maxSort = (tax.subsByCategory.get(category) ?? []).length;
  await db.insert(schema.subcategories).values({
    category,
    name,
    sort: maxSort + 1,
    isSystem: 0,
  });
}

// ---------- smart suggestion engine ----------

type Suggestion = {
  category: string | null;
  subcategory: string;
  confidence: "high" | "medium" | "low";
  basis: string;
  source: "explicit" | "rule" | "history" | "keyword" | "proposal" | "none";
  proposedCategory: string | null;
  proposedSubcategory: string | null;
  proposalKind: "new_category" | "new_subcategory" | null;
  signal: DomainSignal | null;
};

const NO_PROPOSAL = {
  proposedCategory: null,
  proposedSubcategory: null,
  proposalKind: null,
  signal: null,
} as const;

/**
 * Checks the new-category domain signals against an expense nothing
 * else could classify. Restrained by design: a proposal needs the same
 * signal at least twice in the ledger (or one significant amount), no
 * near-synonym may already exist, and a name the user already rejected
 * is never proposed again.
 */
async function detectProposal(
  ctx: Ctx,
  tax: TaxonomyData,
  args: { merchant: string; note: string; amountCents: number },
): Promise<Suggestion | null> {
  const combined = `${args.merchant} ${args.note}`.toLowerCase();
  const db = ctx.db<typeof schema>();
  const rejected = await db
    .select()
    .from(schema.categoryProposals)
    .where(eq(schema.categoryProposals.status, "rejected"));
  const rejectedNames = new Set(rejected.map((p) => p.proposedName));
  for (const signal of DOMAIN_SIGNALS) {
    if (!signal.keywords.some((w) => combined.includes(w))) continue;
    if (rejectedNames.has(signal.name)) continue;
    if (signal.kind === "category") {
      const categoryExists = tax.categories.some((c) =>
        signal.synonyms.some(
          (s) =>
            c.name.toLowerCase().includes(s) ||
            c.displayName.toLowerCase().includes(s),
        ),
      );
      if (categoryExists) continue;
      const coveredBySub = [...tax.subsByCategory.values()].some((list) =>
        list.some((n) => signal.synonyms.includes(n)),
      );
      if (coveredBySub) continue;
    } else {
      if (!tax.byName.has(signal.category)) continue;
      const subs = taxSubcategories(tax, signal.category);
      if (
        subs.some((n) =>
          signal.synonyms.some((s) => n.includes(s) || s.includes(n)),
        )
      ) {
        continue;
      }
    }
    const all = await db.select().from(schema.transactions);
    let count = 1; // the transaction being suggested for
    for (const r of all) {
      if (r.type !== "expense") continue;
      const text = `${r.merchant} ${r.note}`.toLowerCase();
      if (signal.keywords.some((w) => text.includes(w))) count += 1;
    }
    if (
      count < NEW_CATEGORY_MIN_OCCURRENCES &&
      args.amountCents < NEW_CATEGORY_AMOUNT_THRESHOLD_CENTS
    ) {
      continue;
    }
    if (signal.kind === "category") {
      return {
        category: null,
        subcategory: "",
        confidence: "medium",
        basis: `现有分类装不下这一类，提议新建大类「${signal.name}」，放行时一并建好`,
        source: "proposal",
        proposedCategory: signal.name,
        proposedSubcategory: signal.defaultSubcategory,
        proposalKind: "new_category",
        signal,
      };
    }
    return {
      category: signal.category,
      subcategory: "",
      confidence: "medium",
      basis: `提议在「${displayOf(tax, signal.category)}」下新建小类「${signal.name}」，放行时一并建好`,
      source: "proposal",
      proposedCategory: null,
      proposedSubcategory: signal.name,
      proposalKind: "new_subcategory",
      signal,
    };
  }
  return null;
}

/**
 * The smart classification suggestion. Priority: the caller's explicit
 * category > club content rules (Club sub-venues, kids' education,
 * bank penalties, school lunch program) > my learned rules (merchant, then
 * keyword) > my approval history for the same merchant > generic
 * keyword rules > a restrained new-category proposal > no confident
 * guess (stays Uncategorized, flagged low confidence). An explicit
 * category is never overridden; content rules outrank a blanket
 * merchant rule because one club merchant spans many categories.
 */
async function smartSuggest(
  ctx: Ctx,
  tax: TaxonomyData,
  rules: LearnedRules,
  args: {
    type: TxType;
    merchant: string;
    note: string;
    amountCents: number;
    category: string | null;
    time?: string | null;
  },
): Promise<Suggestion> {
  // Dining's subcategory is the meal, decided by this transaction's
  // note and time — never carried over from a learned rule or the
  // merchant's history (the same restaurant is 早茶 one day and 晚餐
  // the next), and never an abolished kind bucket. A still-valid
  // custom Dining subcategory from a rule is kept only when the meal
  // itself cannot be told.
  const diningSub = (category: string, fallback: string): string => {
    if (category !== "Dining") return fallback;
    return (
      suggestDiningSubcategory(args.merchant, args.note, args.time) ||
      (fallback !== "" &&
      taxIsValidSubcategory(tax, category, fallback) &&
      !isLegacyDiningSubcategory(category, fallback)
        ? fallback
        : "")
    );
  };
  if (args.category !== null && args.category !== "Uncategorized") {
    return {
      category: args.category,
      subcategory: "",
      confidence: "high",
      basis: "",
      source: "explicit",
      ...NO_PROPOSAL,
    };
  }
  if (args.type !== "expense") {
    return {
      category: null,
      subcategory: "",
      confidence: "low",
      basis: "",
      source: "none",
      ...NO_PROPOSAL,
    };
  }
  const merchantKey = normalizeKey(args.merchant);
  const combined = `${args.merchant} ${args.note}`.toLowerCase();

  // 0) club content rules — what was bought decides, not the merchant.
  const specific = specificContentSuggestion(
    args.merchant,
    args.note,
    args.amountCents,
    args.time,
  );
  if (specific && tax.byName.has(specific.category)) {
    return {
      category: specific.category,
      subcategory: specific.subcategory,
      confidence: "high",
      basis: specific.basis,
      source: "keyword",
      ...NO_PROPOSAL,
    };
  }

  // 1) my rules — merchant (exact, then containment for chain suffixes)
  if (merchantKey) {
    const exact = rules.merchant.get(merchantKey);
    if (exact && tax.byName.get(exact.category)?.type === "expense") {
      const sub = diningSub(exact.category, exact.subcategory);
      return {
        category: exact.category,
        subcategory: sub,
        confidence: "high",
        basis: `按你上次的规则分到 ${displayOf(tax, exact.category)}${sub ? ` · ${sub}` : ""}`,
        source: "rule",
        ...NO_PROPOSAL,
      };
    }
    for (const [pattern, rule] of rules.merchant) {
      if (
        pattern.length >= 4 &&
        (merchantKey.includes(pattern) || pattern.includes(merchantKey)) &&
        tax.byName.get(rule.category)?.type === "expense"
      ) {
        const sub = diningSub(rule.category, rule.subcategory);
        return {
          category: rule.category,
          subcategory: sub,
          confidence: "high",
          basis: `按你给「${pattern}」定的规则分到 ${displayOf(tax, rule.category)}${sub ? ` · ${sub}` : ""}`,
          source: "rule",
          ...NO_PROPOSAL,
        };
      }
    }
  }
  // 2) my rules — keyword phrases over merchant + note
  for (const rule of rules.keyword) {
    if (
      rule.pattern &&
      combined.includes(rule.pattern) &&
      tax.byName.get(rule.category)?.type === "expense"
    ) {
      const sub = diningSub(rule.category, rule.subcategory);
      return {
        category: rule.category,
        subcategory: sub,
        confidence: "high",
        basis: `按你的规则「${rule.pattern}」分到 ${displayOf(tax, rule.category)}${sub ? ` · ${sub}` : ""}`,
        source: "rule",
        ...NO_PROPOSAL,
      };
    }
  }
  // 3) approval history — the same merchant's confirmed classifications
  if (merchantKey) {
    const db = ctx.db<typeof schema>();
    const confirmed = await db
      .select()
      .from(schema.transactions)
      .where(eq(schema.transactions.status, "confirmed"));
    const counts = new Map<
      string,
      { category: string; subcategory: string; n: number }
    >();
    for (const r of confirmed) {
      if (r.type !== "expense" || r.category === "Uncategorized") continue;
      if (normalizeKey(r.merchant) !== merchantKey) continue;
      const key = `${r.category}\u0000${r.subcategory ?? ""}`;
      const cur = counts.get(key) ?? {
        category: r.category,
        subcategory: r.subcategory ?? "",
        n: 0,
      };
      cur.n += 1;
      counts.set(key, cur);
    }
    let best: { category: string; subcategory: string; n: number } | null =
      null;
    for (const v of counts.values()) {
      if (!best || v.n > best.n) best = v;
    }
    if (best && tax.byName.has(best.category)) {
      const sub = diningSub(best.category, best.subcategory);
      return {
        category: best.category,
        subcategory: sub,
        confidence: best.n >= 2 ? "high" : "medium",
        basis:
          best.n >= 2
            ? `这个商户你之前的 ${best.n} 笔都分到 ${displayOf(tax, best.category)}${sub ? ` · ${sub}` : ""}`
            : `按这个商户上次的分法分到 ${displayOf(tax, best.category)}${sub ? ` · ${sub}` : ""}`,
        source: "history",
        ...NO_PROPOSAL,
      };
    }
  }
  // 4) generic keyword rules
  const kw = keywordCategorySuggestion(args.merchant, args.note, args.time);
  if (kw && tax.byName.has(kw.category)) {
    return {
      category: kw.category,
      subcategory:
        kw.subcategory ||
        suggestSubcategory(kw.category, args.merchant, args.note, args.time),
      confidence: kw.confidence,
      basis: kw.basis,
      source: "keyword",
      ...NO_PROPOSAL,
    };
  }
  // 5) restrained new-category / new-subcategory proposal
  const proposal = await detectProposal(ctx, tax, {
    ...args,
    amountCents: Math.abs(args.amountCents),
  });
  if (proposal) return proposal;
  // 6) no confident guess — stays Uncategorized, flagged for the user
  return {
    category: null,
    subcategory: "",
    confidence: "low",
    basis: "没找到把握足够的分类，先放未分类；你改一次，它下次就记住",
    source: "none",
    ...NO_PROPOSAL,
  };
}

function assertLineItems(
  tax: TaxonomyData,
  category: string,
  items: LineItem[],
  amountCents: number,
) {
  for (const item of items) {
    if (!taxIsValidLineItemSubcategory(tax, category, item.subcategory)) {
      throw new Error(
        `Line item subcategory "${item.subcategory}" is not valid for category "${category}"`,
      );
    }
  }
  if (items.length > 0) {
    const sum = items.reduce((s, i) => s + i.amountCents, 0);
    if (sum !== amountCents) {
      throw new Error(
        `Line items total ${sum} does not match transaction amount ${amountCents}`,
      );
    }
  }
}

/** Fill empty line-item subcategories: my learned item rules first,
 * then the generic item-name keyword rules. */
function withLineItemDefaults(
  tax: TaxonomyData,
  rules: LearnedRules,
  category: string,
  items: LineItem[],
): LineItem[] {
  // Dining lines are never classified by name (the meal is decided
  // once for the whole receipt in reconcileDetail), and a historical
  // receipt's stored line subcategories are preserved as-is.
  if (category === "Dining") return items;
  return items.map((item) => {
    // A subcategory that is not valid for this category (stale taxonomy
    // after a category change) is reset, then re-derived.
    const current = taxIsValidLineItemSubcategory(tax, category, item.subcategory)
      ? item.subcategory
      : "";
    if (current !== "") return { ...item, subcategory: current };
    const rule = rules.item.get(normalizeKey(item.name));
    if (rule && rule.category === category && rule.subcategory !== "") {
      return { ...item, subcategory: rule.subcategory };
    }
    return { ...item, subcategory: classifyLineItem(item.name, category) };
  });
}

/**
 * The one subdivision routine, shared by entry, approval, edits, and the
 * repair sweep so every path subdivides identically:
 *  - line items get subcategories from their names (keyword rules);
 *  - a transaction WITH line items derives its row-level subcategory from
 *    them: exactly one distinct non-tax subcategory → that one; several
 *    → "" (the subdivision lives in the items; the UI labels this state
 *    category alone, not 未细分); none classifiable → "";
 *  - a transaction WITHOUT line items and without a subcategory picks up
 *    the merchant/note keyword suggestion.
 * A non-empty row subcategory on an item-less transaction is an explicit
 * choice and is never overridden.
 *
 * Dining is the meal exception (owner, 2026-12-20): the whole receipt —
 * dishes, 茶位， HST and tip lines alike — carries ONE meal subcategory
 * （早餐/早茶/午餐/晚餐/夜宵/下午茶/咖啡奶茶/孩子午餐）, decided by an
 * explicitly chosen meal first, then a uniform meal already on the
 * lines, then the note/time classifier. No meal signal = "" （待确认）,
 * never a dish-kind fallback and never a 税费 bucket. Historical rows
 * still carrying an abolished kind bucket （正餐/快餐/小吃甜点/外卖） are
 * preserved exactly as stored — row and lines — until a meal is
 * explicitly assigned; `stripLegacyDining` (new entries only) drops
 * kind labels a caller still sends instead of filing by them.
 */
function reconcileDetail(args: {
  tax: TaxonomyData;
  rules: LearnedRules;
  category: string;
  subcategory: string;
  lineItems: LineItem[];
  merchant: string;
  note: string;
  time?: string | null;
  /** The subcategory was explicitly chosen by the user in this edit
   * (including explicitly clearing it to ""). */
  explicitSubcategory?: boolean;
  /** New-entry path: abolished Dining kind labels are dropped, not kept. */
  stripLegacyDining?: boolean;
}): { subcategory: string; lineItems: LineItem[] } {
  if (args.category === "Dining") {
    const items = args.lineItems;
    const unify = (meal: string) => ({
      subcategory: meal,
      lineItems: items.map((i) => ({ ...i, subcategory: meal })),
    });
    const passed = args.subcategory;
    // An explicitly cleared meal stays cleared (lines blank with it).
    if (args.explicitSubcategory && passed === "") return unify("");
    // A chosen meal (or any still-valid Dining subcategory) unifies
    // the whole receipt under it.
    if (
      passed !== "" &&
      taxIsValidSubcategory(args.tax, "Dining", passed) &&
      !isLegacyDiningSubcategory("Dining", passed)
    ) {
      return unify(passed);
    }
    const hasLegacyItems = items.some((i) =>
      isLegacyDiningSubcategory("Dining", i.subcategory),
    );
    // A historical row's stored kind bucket is kept until a meal is
    // assigned — approval, note edits and the sweep never wash it.
    if (
      isLegacyDiningSubcategory("Dining", passed) &&
      !args.stripLegacyDining
    ) {
      return { subcategory: passed, lineItems: items };
    }
    // Lines already uniformly labelled with one meal keep it (the
    // tax/blank lines join that meal).
    const distinct = new Set(
      items
        .map((i) => i.subcategory)
        .filter((s) => s !== "" && s !== TAX_SUBCATEGORY),
    );
    const only = distinct.size === 1 ? ([...distinct][0] ?? "") : "";
    if (
      only !== "" &&
      taxIsValidSubcategory(args.tax, "Dining", only) &&
      !isLegacyDiningSubcategory("Dining", only)
    ) {
      return unify(only);
    }
    if (hasLegacyItems && !args.stripLegacyDining) {
      // Historical split receipt （快餐 + 咖啡奶茶 + 税费）: preserve the
      // stored split; the row derives from the lines as before.
      return {
        subcategory: distinct.size === 1 ? only : "",
        lineItems: items,
      };
    }
    const meal = suggestDiningSubcategory(
      args.merchant,
      args.note,
      args.time,
    );
    if (meal !== "") return unify(meal);
    // No meal can be told: blank （待确认）. Kind/tax labels a caller
    // still sent on a new entry do not survive as buckets.
    return {
      subcategory: "",
      lineItems: items.map((i) => ({
        ...i,
        subcategory:
          i.subcategory !== "" &&
          i.subcategory !== TAX_SUBCATEGORY &&
          taxIsValidSubcategory(args.tax, "Dining", i.subcategory) &&
          !isLegacyDiningSubcategory("Dining", i.subcategory)
            ? i.subcategory
            : "",
      })),
    };
  }
  const lineItems = withLineItemDefaults(
    args.tax,
    args.rules,
    args.category,
    args.lineItems,
  );
  let subcategory = args.subcategory;
  if (lineItems.length > 0) {
    const distinct = new Set(
      lineItems
        .map((i) => i.subcategory)
        .filter((s) => s !== "" && s !== TAX_SUBCATEGORY),
    );
    subcategory = distinct.size === 1 ? ([...distinct][0] ?? "") : "";
  } else if (subcategory === "") {
    subcategory = suggestSubcategory(
      args.category,
      args.merchant,
      args.note,
      args.time,
    );
  }
  return { subcategory, lineItems };
}

/**
 * Resolves a would-be transaction's final category/subcategory/line
 * items: the smart suggestion supplies the category when the caller
 * left the entry in Uncategorized (an explicitly chosen category is
 * never overridden), then the shared subdivision routine runs and
 * everything is validated against the live taxonomy.
 */
async function resolveDetail(
  ctx: Ctx,
  tax: TaxonomyData,
  rules: LearnedRules,
  args: {
    type: TxType;
    amountCents: number;
    category: string;
    subcategory: string;
    lineItems: LineItem[];
    merchant: string;
    note: string;
    time?: string | null;
  },
): Promise<{
  category: string;
  subcategory: string;
  lineItems: LineItem[];
  suggestion: Suggestion;
}> {
  const suggestion = await smartSuggest(ctx, tax, rules, {
    type: args.type,
    merchant: args.merchant,
    note: args.note,
    amountCents: args.amountCents,
    category: args.category,
    time: args.time,
  });
  const category = suggestion.category ?? args.category;
  assertCategoryForType(tax, args.type, category);
  const { subcategory, lineItems } = reconcileDetail({
    tax,
    rules,
    category,
    subcategory:
      args.subcategory !== "" ? args.subcategory : suggestion.subcategory,
    lineItems: args.lineItems,
    merchant: args.merchant,
    note: args.note,
    time: args.time,
    stripLegacyDining: true,
  });
  assertSubcategory(tax, category, subcategory);
  assertLineItems(tax, category, lineItems, args.amountCents);
  return { category, subcategory, lineItems, suggestion };
}

/**
 * The approval write shared by single approve and approve-all:
 *  - a transaction carrying a new-category proposal creates that
 *    category (and its default subcategory) and files under it — the
 *    user's 放行 IS the approval of the new category;
 *  - a new-subcategory proposal likewise creates the subcategory;
 *  - an Uncategorized expense picks up the smart suggestion;
 *  - then the same auto-subdivision as entry runs and the row flips
 *    to confirmed. Approving also teaches the merchant rule (an
 *    existing hand-made correction is never overwritten by this).
 * Throws (via assertLineItems) when line items do not sum to the
 * total — approve-all catches that per row and reports it as skipped.
 */
async function approveRow(ctx: Ctx, row: TxRow): Promise<void> {
  const db = ctx.db<typeof schema>();
  if (row.status !== "pending") {
    throw new Error("Transaction already approved; refresh the inbox");
  }
  await assertTransferValid(ctx, row);
  let tax = await loadTaxonomy(ctx);
  const rules = await loadRules(ctx);
  let category = row.category;
  let subcategory = row.subcategory ?? "";
  let proposedCategory = row.proposedCategory ?? null;
  let proposedSubcategory = row.proposedSubcategory ?? null;

  if (proposedCategory) {
    const signal =
      DOMAIN_SIGNALS.find((s) => s.name === proposedCategory) ?? null;
    await ensureCategoryExists(ctx, tax, proposedCategory, {
      icon: signal?.icon,
      color: signal?.color,
    });
    tax = await loadTaxonomy(ctx);
    if (proposedSubcategory) {
      await ensureSubcategoryExists(ctx, tax, proposedCategory, proposedSubcategory);
      tax = await loadTaxonomy(ctx);
    }
    category = proposedCategory;
    subcategory = proposedSubcategory ?? "";
    await db
      .update(schema.categoryProposals)
      .set({ status: "approved" })
      .where(
        and(
          eq(schema.categoryProposals.txId, row.id),
          eq(schema.categoryProposals.status, "pending"),
        ),
      );
    proposedCategory = null;
    proposedSubcategory = null;
  } else if (proposedSubcategory && category !== "Uncategorized") {
    await ensureSubcategoryExists(ctx, tax, category, proposedSubcategory);
    tax = await loadTaxonomy(ctx);
    subcategory = proposedSubcategory;
    await db
      .update(schema.categoryProposals)
      .set({ status: "approved" })
      .where(
        and(
          eq(schema.categoryProposals.txId, row.id),
          eq(schema.categoryProposals.status, "pending"),
        ),
      );
    proposedSubcategory = null;
  } else if (category === "Uncategorized") {
    const suggestion = await smartSuggest(ctx, tax, rules, {
      type: row.type,
      merchant: row.merchant,
      note: row.note,
      amountCents: row.amountCents,
      category: row.category,
      time: row.time,
    });
    if (suggestion.category) {
      category = suggestion.category;
      if (subcategory === "") subcategory = suggestion.subcategory;
    }
  }

  const detail = reconcileDetail({
    tax,
    rules,
    category,
    subcategory,
    lineItems: parseLineItems(row.lineItems ?? "[]"),
    merchant: row.merchant,
    note: row.note,
    time: row.time,
  });
  assertSubcategory(tax, category, detail.subcategory, {
    allowLegacyDining: true,
  });
  assertLineItems(tax, category, detail.lineItems, row.amountCents);
  await db
    .update(schema.transactions)
    .set({
      status: "confirmed",
      category,
      subcategory: detail.subcategory,
      lineItems: JSON.stringify(detail.lineItems),
      proposedCategory,
      proposedSubcategory,
    })
    .where(eq(schema.transactions.id, row.id));
  if (
    row.type === "expense" &&
    shouldLearnMerchantRule(row.merchant) &&
    row.amountCents >= 0
  ) {
    await learnRule(
      ctx,
      "merchant",
      row.merchant,
      category,
      // An abolished Dining kind bucket is never learned as a rule.
      isLegacyDiningSubcategory(category, detail.subcategory)
        ? ""
        : detail.subcategory,
      "approval",
    );
  }
}

/**
 * Normalizes a refund offset. Callers may send either a negative
 * expense amount or a positive amount with isRefund/refund=true;
 * both store as a negative expense (never income) with line items
 * negated to match when they were sent as positive magnitudes.
 */
function normalizeRefundAmount(args: {
  type: TxType;
  amountCents: number;
  lineItems: LineItem[];
  isRefund?: boolean;
  refund?: boolean;
}): { amountCents: number; lineItems: LineItem[] } {
  const refundFlag = args.isRefund === true || args.refund === true;
  if (args.amountCents === 0) {
    throw new Error("Amount must not be zero");
  }
  if (refundFlag && args.type !== "expense") {
    throw new Error("A refund offset must be an expense, not income or a transfer");
  }
  if (args.amountCents < 0 && args.type !== "expense") {
    throw new Error("Only an expense can be negative (a refund offset)");
  }
  if (args.type !== "expense" || (!refundFlag && args.amountCents > 0)) {
    return { amountCents: args.amountCents, lineItems: args.lineItems };
  }
  const amountCents = -Math.abs(args.amountCents);
  const itemsSum = args.lineItems.reduce((s, i) => s + i.amountCents, 0);
  let lineItems = args.lineItems;
  if (
    lineItems.length > 0 &&
    (itemsSum === Math.abs(amountCents) ||
      (refundFlag && lineItems.every((i) => i.amountCents >= 0)))
  ) {
    lineItems = lineItems.map((i) => ({
      ...i,
      amountCents: -Math.abs(i.amountCents),
    }));
  }
  return { amountCents, lineItems };
}

const txInput = {
  type: z.enum(TX_TYPES),
  // Negative is allowed only for an expense refund offset (validated
  // in normalizeRefundAmount); zero is never a real transaction.
  amountCents: z
    .number()
    .int()
    .min(-100_000_000_00)
    .max(100_000_000_00)
    .refine((v) => v !== 0, "Amount must not be zero"),
  isRefund: z.boolean().default(false),
  refund: z.boolean().default(false),
  category: z.string().min(1).max(40),
  subcategory: z.string().max(40).default(""),
  lineItems: z.array(lineItem).max(200).default([]),
  merchant: z.string().max(120).default(""),
  note: z.string().max(500).default(""),
  accountId: z.number().int().positive().nullable().default(null),
  toAccountId: z.number().int().positive().nullable().default(null),
  date: dateArg,
  postedDate: dateArg.nullable().default(null),
  time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .nullable()
    .default(null),
};

/**
 * Moves every transaction reference from one subcategory name to
 * another inside one category: row-level subcategories and line-item
 * subcategories alike. Used by rename / merge / delete subcategory and
 * by merge-proposal approval, so statistics recompute from the same
 * rows under the new name.
 */
async function migrateSubcategory(
  ctx: Ctx,
  category: string,
  from: string,
  to: string,
): Promise<number> {
  if (from === to) return 0;
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.transactions)
    .where(eq(schema.transactions.category, category));
  let migrated = 0;
  for (const r of rows) {
    const items = parseLineItems(r.lineItems ?? "[]");
    let changed = false;
    const newItems = items.map((i) => {
      if (i.subcategory === from) {
        changed = true;
        return { ...i, subcategory: to };
      }
      return i;
    });
    const newSub = (r.subcategory ?? "") === from ? to : (r.subcategory ?? "");
    if (newSub !== (r.subcategory ?? "")) changed = true;
    if (changed) {
      await db
        .update(schema.transactions)
        .set({ subcategory: newSub, lineItems: JSON.stringify(newItems) })
        .where(eq(schema.transactions.id, r.id));
      migrated += 1;
    }
  }
  return migrated;
}

/**
 * Monthly category housekeeping, generated on read and NEVER applied
 * without the user's approval: reclassify suggestions for historical
 * Uncategorized entries that now classify confidently, merge
 * suggestions for near-duplicate subcategories, and new-category
 * suggestions for Uncategorized themes that keep recurring. A
 * signature that is already pending — or was already rejected — is
 * never generated twice.
 */
async function generateTidyProposals(
  ctx: Ctx,
  tax: TaxonomyData,
  rules: LearnedRules,
): Promise<void> {
  const db = ctx.db<typeof schema>();
  const existing = await db.select().from(schema.categoryProposals);
  const sig = (
    kind: string,
    category: string,
    name: string,
    txId: number | null,
  ) => `${kind}|${category}|${name}|${txId ?? ""}`;
  const taken = new Set(
    existing
      .filter((p) => p.status === "pending" || p.status === "rejected")
      .map((p) => sig(p.kind, p.category, p.proposedName, p.txId ?? null)),
  );
  const insertIfNew = async (
    values: typeof schema.categoryProposals.$inferInsert,
    signature: string,
  ) => {
    if (taken.has(signature)) return;
    taken.add(signature);
    await db.insert(schema.categoryProposals).values(values);
  };

  // A) Historical Uncategorized entries that now classify confidently.
  const uncat = await db
    .select()
    .from(schema.transactions)
    .where(
      and(
        eq(schema.transactions.status, "confirmed"),
        eq(schema.transactions.type, "expense"),
        eq(schema.transactions.category, "Uncategorized"),
      ),
    )
    .orderBy(desc(schema.transactions.id))
    .limit(30);
  for (const row of uncat) {
    const s = await smartSuggest(ctx, tax, rules, {
      type: row.type,
      merchant: row.merchant,
      note: row.note,
      amountCents: row.amountCents,
      category: null,
      time: row.time,
    });
    if (
      s.category &&
      (s.confidence === "high" || s.confidence === "medium")
    ) {
      await insertIfNew(
        {
          kind: "reclassify",
          category: "Uncategorized",
          proposedName: "",
          proposedCategory: s.category,
          proposedSubcategory: s.subcategory,
          txId: row.id,
          reason: `「${row.merchant || row.note || "这笔"}」${s.basis}，建议改分到 ${displayOf(tax, s.category)}${s.subcategory ? ` · ${s.subcategory}` : ""}`,
        },
        sig("reclassify", "Uncategorized", "", row.id),
      );
    }
  }

  // B) Near-duplicate subcategories inside one category (one name
  // contains the other): propose folding the less-used into the other.
  const confirmed = await db
    .select()
    .from(schema.transactions)
    .where(eq(schema.transactions.status, "confirmed"));
  const subUse = new Map<string, number>();
  for (const r of confirmed) {
    const bump = (cat: string, sub: string, cents: number) => {
      if (!sub) return;
      const key = `${cat}\u0000${sub}`;
      // Usage magnitude: a refund leg still proves the subcategory is used.
      subUse.set(key, (subUse.get(key) ?? 0) + Math.abs(cents));
    };
    bump(r.category, r.subcategory ?? "", r.amountCents);
    for (const item of parseLineItems(r.lineItems ?? "[]")) {
      bump(r.category, item.subcategory, item.amountCents);
    }
  }
  for (const [cat, subs] of tax.subsByCategory) {
    for (let i = 0; i < subs.length; i++) {
      for (let j = i + 1; j < subs.length; j++) {
        const a = subs[i] ?? "";
        const b = subs[j] ?? "";
        if (a.length < 2 || b.length < 2) continue;
        if (!a.includes(b) && !b.includes(a)) continue;
        // Built-in seed subcategories are distinct by design even when
        // one name contains the other (Dining 午餐 vs 孩子午餐): never
        // propose merging two of them. User-created near-duplicates
        // still get proposals.
        const seedSubs = SUBCATEGORIES[cat] ?? [];
        if (seedSubs.includes(a) && seedSubs.includes(b)) continue;
        const useA = subUse.get(`${cat}\u0000${a}`) ?? 0;
        const useB = subUse.get(`${cat}\u0000${b}`) ?? 0;
        const from = useA <= useB ? a : b;
        const to = from === a ? b : a;
        await insertIfNew(
          {
            kind: "merge",
            category: cat,
            proposedName: from,
            proposedCategory: to,
            reason: `「${displayOf(tax, cat)}」里的小类「${from}」和「${to}」很像，合并到「${to}」后统计更干净`,
          },
          sig("merge", cat, from, null),
        );
      }
    }
  }

  // C) Uncategorized themes that keep recurring deserve their own
  // category (same restraint threshold as the live suggestion).
  const uncatAll = await db
    .select()
    .from(schema.transactions)
    .where(eq(schema.transactions.category, "Uncategorized"));
  for (const signal of DOMAIN_SIGNALS) {
    if (signal.kind !== "category") continue;
    if (tax.byName.has(signal.name)) continue;
    const n = uncatAll.filter((r) =>
      signal.keywords.some((w) =>
        `${r.merchant} ${r.note}`.toLowerCase().includes(w),
      ),
    ).length;
    if (n >= NEW_CATEGORY_MIN_OCCURRENCES) {
      await insertIfNew(
        {
          kind: "new_category",
          category: "",
          proposedName: signal.name,
          proposedSubcategory: signal.defaultSubcategory,
          proposedIcon: signal.icon,
          proposedColor: signal.color,
          reason: `未分类里已经有 ${n} 笔像是「${signal.name}」方面的支出，建议新建大类单独记`,
        },
        sig("new_category", "", signal.name, null),
      );
    }
  }
}

// ---------- actions ----------

export const Actions = {
  submitForReview: defineAction({
    description:
      "Pushes a chat-parsed or receipt-parsed transaction into the review inbox as a pending entry; it counts nowhere until the user approves it in the ledger. A refund offset is a negative expense in the original category/subcategory (send amountCents negative, or a positive amount with isRefund/refund=true; line items may be negative or positive magnitudes) and never counts as income. Dining is classified by meal, never dish kind: subcategory is one of 早餐/早茶/午餐/晚餐/夜宵/下午茶/咖啡奶茶/孩子午餐 (from the note's meal word, else the time; 早茶/下午茶 only when stated), and every line item of a Dining receipt — dishes, HST and tip alike — carries that one meal subcategory, so send the meal as the row subcategory and leave line subcategories blank or set them all to the meal. Dessert Shop macarons / sweets bought for the kids are Shopping · 甜品, not Dining. When the category is left as Uncategorized, the smart suggestion engine (content rules for Club sub-venues, kids' education and Dessert Shop sweets > learned rules > approval history > generic keywords) classifies it and records its confidence and basis on the entry; when no existing category fits it may attach a new-category/new-subcategory proposal that the user's approval then creates. Callers may also pass proposedCategory/proposedSubcategory explicitly.",
    request: z.object({
      ...txInput,
      source: z.string().max(40).default("chat"),
      proposedCategory: z.string().max(40).nullable().default(null),
      proposedSubcategory: z.string().max(40).nullable().default(null),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const tax = await loadTaxonomy(ctx);
      const rules = await loadRules(ctx);
      const normalized = normalizeRefundAmount(args);
      const detail = await resolveDetail(ctx, tax, rules, {
        ...args,
        amountCents: normalized.amountCents,
        lineItems: normalized.lineItems,
      });
      await assertTransferValid(ctx, args);
      // A caller-supplied proposal only rides along on an entry nobody
      // has explicitly categorized; the auto-detected one comes from
      // the suggestion engine.
      let proposedCategory = detail.suggestion.proposedCategory;
      let proposedSubcategory = detail.suggestion.proposedSubcategory;
      let proposalKind = detail.suggestion.proposalKind;
      if (args.proposedCategory && args.category === "Uncategorized") {
        proposedCategory = args.proposedCategory;
        proposalKind = "new_category";
      }
      if (args.proposedSubcategory) {
        proposedSubcategory = args.proposedSubcategory;
        if (!proposedCategory && proposalKind === null) {
          proposalKind = "new_subcategory";
        }
      }
      const signal =
        detail.suggestion.signal ??
        DOMAIN_SIGNALS.find(
          (s) => s.name === (proposedCategory ?? proposedSubcategory),
        ) ??
        null;
      const db = ctx.db<typeof schema>();
      const {
        lineItems: _li,
        proposedCategory: _pc,
        proposedSubcategory: _ps,
        isRefund: _isRefund,
        refund: _refund,
        ...rest
      } = args;
      const result = await db
        .insert(schema.transactions)
        .values({
          ...rest,
          amountCents: normalized.amountCents,
          category: detail.category,
          subcategory: detail.subcategory,
          lineItems: JSON.stringify(detail.lineItems),
          status: "pending",
          suggestionConfidence:
            detail.suggestion.source === "explicit"
              ? ""
              : detail.suggestion.confidence,
          suggestionNote:
            detail.suggestion.source === "explicit"
              ? ""
              : detail.suggestion.basis,
          proposedCategory,
          proposedSubcategory,
        })
        .returning({ id: schema.transactions.id });
      const inserted = result[0];
      if (!inserted) throw new Error("submitForReview: insert returned no rows");
      if (proposedCategory || proposedSubcategory) {
        await db.insert(schema.categoryProposals).values({
          kind: proposalKind ?? (proposedCategory ? "new_category" : "new_subcategory"),
          category: proposalKind === "new_subcategory" ? detail.category : "",
          proposedName: proposedCategory ?? proposedSubcategory ?? "",
          proposedSubcategory: proposedCategory
            ? (proposedSubcategory ?? "")
            : "",
          proposedIcon: signal?.icon ?? "tag",
          proposedColor: signal?.color ?? colorForName(proposedCategory ?? proposedSubcategory ?? ""),
          txId: inserted.id,
          reason: detail.suggestion.basis,
        });
      }
      ctx.invalidateQueries({ queryKeys: TX_QUERY_KEYS });
      return { id: inserted.id };
    },
  }),

  addTransaction: defineAction({
    description:
      "Adds a confirmed transaction (expense, income, or transfer) directly to the ledger. A refund offset is a negative expense in the original category/subcategory (amountCents negative, or positive with isRefund/refund=true), never income. Dining subcategory is the meal （早餐/早茶/午餐/晚餐/夜宵/下午茶/咖啡奶茶/孩子午餐）, never a dish kind, and all of a Dining receipt's line items (HST and tip included) carry that one meal; sweets bought as goods are Shopping · 甜品.",
    request: z.object(txInput),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const tax = await loadTaxonomy(ctx);
      const rules = await loadRules(ctx);
      const normalized = normalizeRefundAmount(args);
      const detail = await resolveDetail(ctx, tax, rules, {
        ...args,
        amountCents: normalized.amountCents,
        lineItems: normalized.lineItems,
      });
      await assertTransferValid(ctx, args);
      const db = ctx.db<typeof schema>();
      const {
        lineItems: _li,
        isRefund: _isRefund,
        refund: _refund,
        ...rest
      } = args;
      const result = await db
        .insert(schema.transactions)
        .values({
          ...rest,
          amountCents: normalized.amountCents,
          category: detail.category,
          subcategory: detail.subcategory,
          lineItems: JSON.stringify(detail.lineItems),
          status: "confirmed",
          source: "manual",
        })
        .returning({ id: schema.transactions.id });
      const inserted = result[0];
      if (!inserted) throw new Error("addTransaction: insert returned no rows");
      ctx.invalidateQueries({ queryKeys: TX_QUERY_KEYS });
      return { id: inserted.id };
    },
  }),

  suggestCategory: defineAction({
    description:
      "Smart classification suggestion for a would-be transaction: returns the category/subcategory to use, the confidence (high/medium/low), the basis in words, and — when no existing category fits but the same kind of expense keeps appearing — a proposed new category or subcategory for the user to approve. Priority: an explicitly given category (never overridden) > content rules (club lessons/dues/restaurant/shop, kids' education, bank NSF fees, school lunch program staying Dining · 孩子午餐， sweets bought as goods going to Shopping · 甜品） > the user's learned rules > their approval history for the merchant > generic keyword rules. Dining's subcategory is always the meal （早餐/早茶/午餐/晚餐/夜宵/下午茶/咖啡奶茶/孩子午餐） from the note's meal word or the optional time (HH:MM) — pass time when known; 早茶/下午茶 are never guessed from the clock, and an untellable meal returns an empty subcategory. Null category means no confident suggestion; the entry stays Uncategorized.",
    request: z.object({
      type: z.enum(TX_TYPES),
      merchant: z.string().max(120).default(""),
      note: z.string().max(500).default(""),
      category: z.string().max(40).nullable().default(null),
      time: z
        .string()
        .regex(/^\d{2}:\d{2}$/)
        .nullable()
        .default(null),
      amountCents: z
        .number()
        .int()
        .min(-100_000_000_00)
        .max(100_000_000_00)
        .default(0),
    }),
    response: z.object({
      category: z.string().nullable(),
      subcategory: z.string(),
      source: z.enum([
        "explicit",
        "rule",
        "history",
        "keyword",
        "proposal",
        "none",
      ]),
      confidence: z.enum(["high", "medium", "low"]),
      basis: z.string(),
      proposedCategory: z.string().nullable(),
      proposedSubcategory: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const tax = await loadTaxonomy(ctx);
      const rules = await loadRules(ctx);
      const suggestion = await smartSuggest(ctx, tax, rules, {
        type: args.type,
        merchant: args.merchant,
        note: args.note,
        amountCents: args.amountCents,
        category: args.category,
        time: args.time,
      });
      const category = suggestion.category;
      return {
        category,
        subcategory:
          category !== null
            ? suggestion.subcategory !== ""
              ? suggestion.subcategory
              : suggestSubcategory(
                  category,
                  args.merchant,
                  args.note,
                  args.time,
                )
            : "",
        source: suggestion.source,
        confidence: suggestion.confidence,
        basis: suggestion.basis,
        proposedCategory: suggestion.proposedCategory,
        proposedSubcategory: suggestion.proposedSubcategory,
      };
    },
  }),

  getTaxonomy: defineAction({
    description:
      "Returns the subcategory taxonomy per category from the live category tables (base taxonomy plus any user-approved categories), so agents and the UI share one source of truth for layer-2 classification.",
    request: z.object({}),
    response: z.object({
      subcategories: z.record(z.string(), z.array(z.string())),
    }),
    async handler(ctx): Promise<{ subcategories: Record<string, string[]> }> {
      const tax = await loadTaxonomy(ctx);
      const out: Record<string, string[]> = {};
      for (const c of tax.categories) {
        out[c.name] = [...taxSubcategories(tax, c.name)];
      }
      return { subcategories: out };
    },
  }),

  recategorizeAlcoholTransactions: defineAction({
    description:
      "Moves expense transactions whose merchant is LCBO out of Groceries or Uncategorized into the 酒水 category, in place (rows are never deleted or duplicated, pending rows stay pending). Idempotent — rows already in 酒水 or explicitly categorized otherwise are untouched, and a second run updates nothing.",
    request: z.object({}),
    response: z.object({ updated: z.number() }),
    async handler(ctx): Promise<{ updated: number }> {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.transactions)
        .where(
          and(
            eq(schema.transactions.type, "expense"),
            inArray(schema.transactions.category, [
              "Groceries",
              "Uncategorized",
            ]),
            like(schema.transactions.merchant, "%LCBO%"),
          ),
        );
      for (const row of rows) {
        await db
          .update(schema.transactions)
          .set({ category: "酒水" })
          .where(eq(schema.transactions.id, row.id));
      }
      if (rows.length > 0) ctx.invalidateQueries({ queryKeys: TX_QUERY_KEYS });
      return { updated: rows.length };
    },
  }),

  listPending: defineAction({
    description: "Lists transactions waiting in the review inbox, newest first.",
    request: z.object({}),
    response: z.object({ items: z.array(txOut) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.transactions)
        .where(eq(schema.transactions.status, "pending"))
        .orderBy(desc(schema.transactions.createdAt), desc(schema.transactions.id));
      return { items: rows.map(toTxOut) };
    },
  }),

  approveTransaction: defineAction({
    description:
      "Approves a pending inbox transaction so it counts in the ledger. Approval runs the same auto-subdivision as entry: an Uncategorized expense picks up the smart suggestion, line items pick up subcategories from their names, and the row subcategory is derived from the line items or the merchant/note keywords — so a released entry does not stay 未细分 when a rule can classify it. A transaction carrying a proposedCategory/proposedSubcategory creates that category/subcategory as part of the approval. Optional category/subcategory arguments correct the classification at approval time (recorded as one of my rules); optional proposedCategory/proposedSubcategory arguments attach a new-category proposal to be created by this approval.",
    request: z.object({
      id: z.number().int().positive(),
      category: z.string().min(1).max(40).optional(),
      subcategory: z.string().max(40).optional(),
      proposedCategory: z.string().max(40).nullable().optional(),
      proposedSubcategory: z.string().max(40).nullable().optional(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.transactions)
        .where(eq(schema.transactions.id, args.id))
        .limit(1);
      let row = rows[0];
      if (!row) throw new Error("Transaction not found");
      // A replayed/stale approval must not reclassify a confirmed row
      // or write a correction rule: check state before any write.
      if (row.status !== "pending") {
        throw new Error("Transaction already approved; refresh the inbox");
      }
      if (args.category !== undefined || args.subcategory !== undefined) {
        const tax = await loadTaxonomy(ctx);
        const nextCategory = args.category ?? row.category;
        assertCategoryForType(tax, row.type, nextCategory);
        let nextSubcategory = args.subcategory ?? (row.subcategory ?? "");
        if (
          !taxIsValidSubcategory(tax, nextCategory, nextSubcategory) &&
          !(
            // Keeping a historical Dining row's stored kind bucket is
            // fine; newly choosing one is not (it washes to "").
            args.subcategory === undefined &&
            isLegacyDiningSubcategory(nextCategory, nextSubcategory)
          )
        ) {
          nextSubcategory = "";
        }
        assertSubcategory(tax, nextCategory, nextSubcategory, {
          allowLegacyDining: true,
        });
        await db
          .update(schema.transactions)
          .set({
            category: nextCategory,
            subcategory: nextSubcategory,
            proposedCategory: null,
            proposedSubcategory: null,
            suggestionConfidence: "",
            suggestionNote: "",
          })
          .where(eq(schema.transactions.id, row.id));
        if (row.type === "expense" && shouldLearnMerchantRule(row.merchant)) {
          await learnRule(
            ctx,
            "merchant",
            row.merchant,
            nextCategory,
            isLegacyDiningSubcategory(nextCategory, nextSubcategory)
              ? ""
              : nextSubcategory,
            "correction",
          );
        }
        const refreshed = await db
          .select()
          .from(schema.transactions)
          .where(eq(schema.transactions.id, args.id))
          .limit(1);
        row = refreshed[0] ?? row;
      }
      if (
        args.proposedCategory !== undefined ||
        args.proposedSubcategory !== undefined
      ) {
        await db
          .update(schema.transactions)
          .set({
            proposedCategory:
              args.proposedCategory !== undefined
                ? args.proposedCategory
                : row.proposedCategory,
            proposedSubcategory:
              args.proposedSubcategory !== undefined
                ? args.proposedSubcategory
                : row.proposedSubcategory,
          })
          .where(eq(schema.transactions.id, row.id));
        const refreshed = await db
          .select()
          .from(schema.transactions)
          .where(eq(schema.transactions.id, args.id))
          .limit(1);
        row = refreshed[0] ?? row;
      }
      await approveRow(ctx, row);
      ctx.invalidateQueries({ queryKeys: TX_QUERY_KEYS });
      return { ok: true };
    },
  }),

  approveAllTransactions: defineAction({
    description:
      "Approves exactly the pending inbox transactions the user confirmed, in one pass, with the same auto-subdivision as a single approval. The request must list the batch as {id, version} pairs captured when the confirmation was shown (version comes from listPending); rows added since, rows no longer pending, and rows edited since (version mismatch) are never approved — they stay in the inbox and are reported as skipped with a reason. Rows whose line items do not sum to the transaction total, and rows carrying a new-category/subcategory proposal, also stay pending for individual review (design-spec §6.2). An empty batch is rejected: refresh and confirm again.",
    request: z.object({
      items: z
        .array(
          z.object({
            id: z.number().int().positive(),
            version: z.string().min(1).max(64),
          }),
        )
        .max(500)
        .default([]),
    }),
    response: z.object({
      approved: z.number(),
      approvedIds: z.array(z.number()),
      skipped: z.array(
        z.object({
          id: z.number(),
          merchant: z.string(),
          reason: z.string(),
        }),
      ),
    }),
    async handler(ctx, args): Promise<{
      approved: number;
      approvedIds: number[];
      skipped: { id: number; merchant: string; reason: string }[];
    }> {
      if (args.items.length === 0) {
        throw new Error(
          "No confirmed batch to approve; refresh the inbox and confirm again",
        );
      }
      const db = ctx.db<typeof schema>();
      const wanted = new Map(args.items.map((i) => [i.id, i.version]));
      const rows = await db
        .select()
        .from(schema.transactions)
        .where(inArray(schema.transactions.id, [...wanted.keys()]))
        .orderBy(asc(schema.transactions.id));
      const byId = new Map(rows.map((r) => [r.id, r]));
      const approvedIds: number[] = [];
      const skipped: { id: number; merchant: string; reason: string }[] = [];
      for (const item of args.items) {
        const row = byId.get(item.id);
        if (!row) {
          skipped.push({ id: item.id, merchant: "", reason: "not_found" });
          continue;
        }
        if (row.status !== "pending") {
          skipped.push({ id: row.id, merchant: row.merchant, reason: "already_approved" });
          continue;
        }
        if (txVersion(row) !== item.version) {
          skipped.push({ id: row.id, merchant: row.merchant, reason: "changed_since_confirm" });
          continue;
        }
        if (row.proposedCategory || row.proposedSubcategory) {
          skipped.push({ id: row.id, merchant: row.merchant, reason: "needs_review" });
          continue;
        }
        try {
          await approveRow(ctx, row);
          approvedIds.push(row.id);
        } catch (e) {
          skipped.push({
            id: row.id,
            merchant: row.merchant,
            reason: e instanceof Error ? e.message : "approval_failed",
          });
        }
      }
      if (approvedIds.length > 0)
        ctx.invalidateQueries({ queryKeys: TX_QUERY_KEYS });
      return { approved: approvedIds.length, approvedIds, skipped };
    },
  }),

  unapproveTransaction: defineAction({
    description:
      "Moves a confirmed transaction back to pending (undoing an approval from the inbox's 已放行 list); it stops counting in every statistic until it is approved again.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.transactions)
        .set({ status: "pending" })
        .where(eq(schema.transactions.id, args.id));
      ctx.invalidateQueries({ queryKeys: TX_QUERY_KEYS });
      return { ok: true };
    },
  }),

  listRecentConfirmed: defineAction({
    description:
      "Lists the most recently entered confirmed transactions (newest first) for the inbox's 已放行 segment, where an approval can be undone.",
    request: z.object({ limit: z.number().int().positive().max(200).default(50) }),
    response: z.object({ items: z.array(txOut) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.transactions)
        .where(eq(schema.transactions.status, "confirmed"))
        .orderBy(desc(schema.transactions.id))
        .limit(args.limit);
      return { items: rows.map(toTxOut) };
    },
  }),

  subdivideTransactions: defineAction({
    description:
      "Auto-subdivision sweep over every transaction (pending and confirmed): fills line-item subcategories from item names, derives each row's subcategory from its line items or the merchant/note keywords, and suggests a category for expenses still in Uncategorized. Never overrides a category or subcategory someone chose, never invents line items, and is idempotent — a second run updates nothing.",
    request: z.object({}),
    response: z.object({ scanned: z.number(), updated: z.number() }),
    async handler(ctx): Promise<{ scanned: number; updated: number }> {
      const db = ctx.db<typeof schema>();
      const tax = await loadTaxonomy(ctx);
      const rules = await loadRules(ctx);
      const rows = await db.select().from(schema.transactions);
      let updated = 0;
      for (const row of rows) {
        let category = row.category;
        if (row.type === "expense" && category === "Uncategorized") {
          const suggestion = await smartSuggest(ctx, tax, rules, {
            type: row.type,
            merchant: row.merchant,
            note: row.note,
            amountCents: row.amountCents,
            category: row.category,
            time: row.time,
          });
          if (suggestion.category) category = suggestion.category;
        }
        const items = parseLineItems(row.lineItems ?? "[]");
        const { subcategory, lineItems } = reconcileDetail({
          tax,
          rules,
          category,
          subcategory: row.subcategory ?? "",
          lineItems: items,
          merchant: row.merchant,
          note: row.note,
          time: row.time,
        });
        if (!taxIsValidSubcategory(tax, category, subcategory)) continue;
        const itemsChanged =
          JSON.stringify(lineItems) !== JSON.stringify(items);
        // Line-item sums are only enforced when the items themselves
        // change; pre-existing rows are never blocked by this sweep.
        if (itemsChanged) {
          const sum = lineItems.reduce((s, i) => s + i.amountCents, 0);
          if (lineItems.length > 0 && sum !== row.amountCents) continue;
        }
        if (
          category === row.category &&
          subcategory === (row.subcategory ?? "") &&
          !itemsChanged
        ) {
          continue;
        }
        await db
          .update(schema.transactions)
          .set({
            category,
            subcategory,
            lineItems: JSON.stringify(lineItems),
          })
          .where(eq(schema.transactions.id, row.id));
        updated += 1;
      }
      if (updated > 0) ctx.invalidateQueries({ queryKeys: TX_QUERY_KEYS });
      return { scanned: rows.length, updated };
    },
  }),

  rejectTransaction: defineAction({
    description: "Deletes a pending inbox transaction the user does not recognize. Any new-category proposal attached to it is rejected with it, so the same category is not proposed again.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.categoryProposals)
        .set({ status: "rejected" })
        .where(
          and(
            eq(schema.categoryProposals.txId, args.id),
            eq(schema.categoryProposals.status, "pending"),
          ),
        );
      await db
        .delete(schema.transactions)
        .where(
          and(
            eq(schema.transactions.id, args.id),
            eq(schema.transactions.status, "pending"),
          ),
        );
      ctx.invalidateQueries({ queryKeys: TX_QUERY_KEYS });
      return { ok: true };
    },
  }),

  updateTransaction: defineAction({
    description:
      "Edits a transaction's category, note, merchant, amount, date, or accounts. Changing the type re-validates the category against the live taxonomy. A refund offset stays a negative expense in its category (amountCents negative, or isRefund/refund=true to flip the current amount and line items negative); it is never converted to income.",
    request: z.object({
      id: z.number().int().positive(),
      type: z.enum(TX_TYPES).optional(),
      amountCents: z
        .number()
        .int()
        .min(-100_000_000_00)
        .max(100_000_000_00)
        .refine((v) => v !== 0, "Amount must not be zero")
        .optional(),
      isRefund: z.boolean().optional(),
      refund: z.boolean().optional(),
      category: z.string().min(1).max(40).optional(),
      subcategory: z.string().max(40).optional(),
      lineItems: z.array(lineItem).max(200).optional(),
      merchant: z.string().max(120).optional(),
      note: z.string().max(500).optional(),
      accountId: z.number().int().positive().nullable().optional(),
      toAccountId: z.number().int().positive().nullable().optional(),
      date: dateArg.optional(),
      postedDate: dateArg.nullable().optional(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.transactions)
        .where(eq(schema.transactions.id, args.id))
        .limit(1);
      const current = rows[0];
      if (!current) throw new Error("Transaction not found");
      const tax = await loadTaxonomy(ctx);
      const rules = await loadRules(ctx);
      const nextType = args.type ?? current.type;
      const nextMerchant = args.merchant ?? current.merchant;
      const nextNote = args.note ?? current.note;
      // An explicitly passed category always wins. Without one, an
      // expense still sitting in Uncategorized picks up the smart
      // suggestion for its (possibly just edited) merchant/note.
      let nextCategory: string;
      if (args.category !== undefined) {
        nextCategory = args.category;
      } else if (nextType === "expense" && current.category === "Uncategorized") {
        const suggestion = await smartSuggest(ctx, tax, rules, {
          type: nextType,
          merchant: nextMerchant,
          note: nextNote,
          amountCents: args.amountCents ?? current.amountCents,
          category: null,
          time: current.time,
        });
        nextCategory = suggestion.category ?? current.category;
      } else {
        nextCategory = current.category;
      }
      assertCategoryForType(tax, nextType, nextCategory);
      const normalized = normalizeRefundAmount({
        type: nextType,
        amountCents: args.amountCents ?? current.amountCents,
        lineItems:
          args.lineItems ?? parseLineItems(current.lineItems ?? "[]"),
        isRefund: args.isRefund,
        refund: args.refund,
      });
      const nextAmount = normalized.amountCents;
      const categoryChanged = nextCategory !== current.category;
      // Subcategory: explicit wins; a category change clears an
      // incompatible subcategory; otherwise an empty one may pick up the
      // keyword suggestion for the (possibly edited) merchant/note.
      // A historical Dining receipt still split by abolished kind
      // buckets keeps its stored split on unrelated edits — only an
      // explicitly assigned meal replaces it.
      const currentItems = parseLineItems(current.lineItems ?? "[]");
      const legacyDiningSplit =
        nextCategory === "Dining" &&
        !categoryChanged &&
        currentItems.some((i) =>
          isLegacyDiningSubcategory("Dining", i.subcategory),
        );
      let nextSubcategory: string;
      if (args.subcategory !== undefined) {
        nextSubcategory = args.subcategory;
      } else if (legacyDiningSplit) {
        nextSubcategory = current.subcategory;
      } else if (categoryChanged) {
        nextSubcategory = taxIsValidSubcategory(tax, nextCategory, current.subcategory)
          ? current.subcategory
          : suggestSubcategory(
              nextCategory,
              nextMerchant,
              nextNote,
              current.time,
            );
      } else if (current.subcategory === "") {
        nextSubcategory = suggestSubcategory(
          nextCategory,
          nextMerchant,
          nextNote,
          current.time,
        );
      } else {
        nextSubcategory = current.subcategory;
      }
      const nextLineItems = withLineItemDefaults(
        tax,
        rules,
        nextCategory,
        normalized.lineItems,
      );
      // Line items belong to the old category's taxonomy; drop them when
      // the category changes unless new ones were passed explicitly.
      let effectiveLineItems =
        categoryChanged && args.lineItems === undefined ? [] : nextLineItems;
      // A transaction with line items derives its row subcategory from
      // them (the same rule as entry and approval), so the stored value
      // can never contradict the items the totals are computed from.
      // Dining instead unifies the whole receipt under the chosen (or
      // note/time-derived) meal, HST and tip lines included.
      if (effectiveLineItems.length > 0 || nextCategory === "Dining") {
        const derived = reconcileDetail({
          tax,
          rules,
          category: nextCategory,
          subcategory:
            nextCategory === "Dining" ? nextSubcategory : "",
          lineItems: effectiveLineItems,
          merchant: nextMerchant,
          note: nextNote,
          time: current.time,
          explicitSubcategory: args.subcategory !== undefined,
        });
        nextSubcategory = derived.subcategory;
        effectiveLineItems = derived.lineItems;
      }
      assertSubcategory(tax, nextCategory, nextSubcategory, {
        // Keeping a historical row's stored kind bucket is fine;
        // newly assigning one is rejected.
        allowLegacyDining: nextSubcategory === (current.subcategory ?? ""),
      });
      assertLineItems(tax, nextCategory, effectiveLineItems, nextAmount);
      const patch: Partial<TxRow> = {};
      if (args.type !== undefined) patch.type = args.type;
      if (nextAmount !== current.amountCents) patch.amountCents = nextAmount;
      if (nextCategory !== current.category) patch.category = nextCategory;
      if (nextSubcategory !== current.subcategory)
        patch.subcategory = nextSubcategory;
      if (
        JSON.stringify(effectiveLineItems) !==
        JSON.stringify(parseLineItems(current.lineItems ?? "[]"))
      )
        patch.lineItems = JSON.stringify(effectiveLineItems);
      if (args.merchant !== undefined) patch.merchant = args.merchant;
      if (args.note !== undefined) patch.note = args.note;
      if (args.accountId !== undefined) patch.accountId = args.accountId;
      if (args.toAccountId !== undefined) patch.toAccountId = args.toAccountId;
      if (args.date !== undefined) patch.date = args.date;
      if (args.postedDate !== undefined) patch.postedDate = args.postedDate;
      if (nextType !== "transfer") patch.toAccountId = null;
      // Validate the merged row, not just the patch: clearing the
      // destination of a transfer (or pointing it at its source) is
      // rejected and the stored row is left untouched.
      await assertTransferValid(ctx, {
        type: nextType,
        accountId:
          patch.accountId !== undefined ? patch.accountId : current.accountId,
        toAccountId:
          patch.toAccountId !== undefined
            ? patch.toAccountId
            : current.toAccountId,
      });
      // A hand-made classification change is a correction: it drops any
      // pending new-category proposal riding on this transaction (the
      // user chose differently, so the new category is not built) and
      // is recorded in "my rules" so the same merchant/item classifies
      // itself next time.
      const userCorrected =
        (args.category !== undefined && args.category !== current.category) ||
        (args.subcategory !== undefined &&
          args.subcategory !== (current.subcategory ?? ""));
      if (userCorrected) {
        patch.suggestionConfidence = "";
        patch.suggestionNote = "";
      }
      if (
        userCorrected &&
        (current.proposedCategory || current.proposedSubcategory)
      ) {
        patch.proposedCategory = null;
        patch.proposedSubcategory = null;
        await db
          .update(schema.categoryProposals)
          .set({ status: "rejected" })
          .where(
            and(
              eq(schema.categoryProposals.txId, args.id),
              eq(schema.categoryProposals.status, "pending"),
            ),
          );
      }
      await db
        .update(schema.transactions)
        .set(patch)
        .where(eq(schema.transactions.id, args.id));
      if (userCorrected && nextType === "expense" && shouldLearnMerchantRule(nextMerchant)) {
        await learnRule(
          ctx,
          "merchant",
          nextMerchant,
          nextCategory,
          isLegacyDiningSubcategory(nextCategory, nextSubcategory)
            ? ""
            : nextSubcategory,
          "correction",
        );
      }
      // Dining lines carry the meal, not a per-item kind — there is
      // no item rule to learn from them.
      if (args.lineItems !== undefined && nextCategory !== "Dining") {
        const prevByName = new Map(
          parseLineItems(current.lineItems ?? "[]").map((i) => [
            normalizeKey(i.name),
            i.subcategory,
          ]),
        );
        for (const item of effectiveLineItems) {
          const prev = prevByName.get(normalizeKey(item.name));
          if (
            prev !== undefined &&
            prev !== item.subcategory &&
            item.subcategory !== ""
          ) {
            await learnRule(
              ctx,
              "item",
              item.name,
              nextCategory,
              item.subcategory,
              "correction",
            );
          }
        }
      }
      ctx.invalidateQueries({ queryKeys: TX_QUERY_KEYS });
      return { ok: true };
    },
  }),

  deleteTransaction: defineAction({
    description: "Permanently deletes a transaction from the ledger.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.transactions)
        .where(eq(schema.transactions.id, args.id));
      ctx.invalidateQueries({ queryKeys: TX_QUERY_KEYS });
      return { ok: true };
    },
  }),

  listTransactions: defineAction({
    description:
      "Lists confirmed transactions for a month, optionally filtered by one date, type, category, subcategory, or a merchant/note/line-item search string.",
    request: z.object({
      month: monthArg,
      date: dateArg.nullable().default(null),
      type: z.enum(TX_TYPES).nullable().default(null),
      category: z.string().max(40).nullable().default(null),
      subcategory: z.string().max(40).nullable().default(null),
      query: z.string().max(120).default(""),
    }),
    response: z.object({ items: z.array(txOut) }),
    async handler(ctx, args) {
      const { start, end } = monthRange(args.month);
      const db = ctx.db<typeof schema>();
      const conditions = [
        eq(schema.transactions.status, "confirmed"),
        gte(schema.transactions.date, start),
        lt(schema.transactions.date, end),
      ];
      if (args.date) conditions.push(eq(schema.transactions.date, args.date));
      if (args.type) conditions.push(eq(schema.transactions.type, args.type));
      if (args.category)
        conditions.push(eq(schema.transactions.category, args.category));
      const rows = await db
        .select()
        .from(schema.transactions)
        .where(and(...conditions))
        .orderBy(
          desc(schema.transactions.date),
          desc(schema.transactions.time),
          desc(schema.transactions.id),
        );
      let result = rows;
      if (args.subcategory) {
        result = result.filter((r) => {
          const items = parseLineItems(r.lineItems ?? "[]");
          if (args.subcategory === "__none__") {
            // Explicit "unsubdivided": no row-level subcategory and no
            // line item carries one either.
            return (
              (r.subcategory ?? "") === "" &&
              items.every((i) => i.subcategory === "")
            );
          }
          if ((r.subcategory ?? "") === args.subcategory) return true;
          return items.some((i) => i.subcategory === args.subcategory);
        });
      }
      const q = args.query.trim().toLowerCase();
      const displayByName = await searchDisplayByName(ctx, q);
      const filtered = q
        ? result.filter((r) => matchesSearchQuery(r, q, displayByName))
        : result;
      return { items: filtered.map(toTxOut) };
    },
  }),

  listFlow: defineAction({
    description:
      "Lists ALL transactions for a month — confirmed and pending — for the 流水 page, with the same filters as listTransactions (date, type, category, subcategory incl. line items, merchant/note/line-item search). Pending rows are included with their status so the UI can tag them; day totals must be computed from confirmed rows only.",
    request: z.object({
      month: monthArg,
      date: dateArg.nullable().default(null),
      type: z.enum(TX_TYPES).nullable().default(null),
      category: z.string().max(40).nullable().default(null),
      subcategory: z.string().max(40).nullable().default(null),
      query: z.string().max(120).default(""),
    }),
    response: z.object({ items: z.array(txOut) }),
    async handler(ctx, args) {
      const { start, end } = monthRange(args.month);
      const db = ctx.db<typeof schema>();
      const conditions = [
        gte(schema.transactions.date, start),
        lt(schema.transactions.date, end),
      ];
      if (args.date) conditions.push(eq(schema.transactions.date, args.date));
      if (args.type) conditions.push(eq(schema.transactions.type, args.type));
      if (args.category)
        conditions.push(eq(schema.transactions.category, args.category));
      const rows = await db
        .select()
        .from(schema.transactions)
        .where(and(...conditions))
        .orderBy(
          desc(schema.transactions.date),
          desc(schema.transactions.time),
          desc(schema.transactions.id),
        );
      let result = rows;
      if (args.subcategory) {
        result = result.filter((r) => {
          const items = parseLineItems(r.lineItems ?? "[]");
          if (args.subcategory === "__none__") {
            return (
              (r.subcategory ?? "") === "" &&
              items.every((i) => i.subcategory === "")
            );
          }
          if ((r.subcategory ?? "") === args.subcategory) return true;
          return items.some((i) => i.subcategory === args.subcategory);
        });
      }
      const q = args.query.trim().toLowerCase();
      const displayByName = await searchDisplayByName(ctx, q);
      const filtered = q
        ? result.filter((r) => matchesSearchQuery(r, q, displayByName))
        : result;
      return { items: filtered.map(toTxOut) };
    },
  }),

  searchTransactions: defineAction({
    description:
      "Spotlight search across the whole ledger (all months, confirmed and pending): matches merchant, note, subcategory, line-item names, and category by canonical key or Chinese display name, newest first, capped at 30 rows. Empty query returns no rows.",
    request: z.object({
      query: z.string().max(120).default(""),
    }),
    response: z.object({ items: z.array(txOut) }),
    async handler(ctx, args) {
      const q = args.query.trim().toLowerCase();
      if (!q) return { items: [] };
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.transactions)
        .orderBy(
          desc(schema.transactions.date),
          desc(schema.transactions.time),
          desc(schema.transactions.id),
        );
      const displayByName = await searchDisplayByName(ctx, q);
      return {
        items: rows
          .filter((r) => matchesSearchQuery(r, q, displayByName))
          .slice(0, 30)
          .map(toTxOut),
      };
    },
  }),

  getMonthOverview: defineAction({
    description:
      "Monthly dashboard numbers for one month: income, expense, and net cash flow totals (transfers excluded, by type; negative expense refunds net against their category and never count as income), daily expense totals for the heatmap, per-category expense totals including categories whose confirmed activity nets to zero, pending expense totals by category (excluded from every confirmed total), budget limits, and the monthly budget setting.",
    request: z.object({ month: monthArg }),
    response: z.object({
      month: z.string(),
      totalIncomeCents: z.number(),
      totalExpenseCents: z.number(),
      netCashFlowCents: z.number(),
      monthlyBudgetCents: z.number().nullable(),
      categoryBudgets: z.array(
        z.object({ category: z.string(), limitCents: z.number() }),
      ),
      byCategory: z.array(
        z.object({ category: z.string(), totalCents: z.number(), count: z.number() }),
      ),
      bySubcategory: z.array(
        z.object({
          category: z.string(),
          subcategory: z.string(),
          totalCents: z.number(),
        }),
      ),
      incomeByCategory: z.array(
        z.object({
          category: z.string(),
          totalCents: z.number(),
          count: z.number(),
        }),
      ),
      incomeCount: z.number(),
      largestIncome: z
        .object({
          merchant: z.string(),
          category: z.string(),
          amountCents: z.number(),
          date: z.string(),
        })
        .nullable(),
      pendingByCategory: z.array(
        z.object({
          category: z.string(),
          totalCents: z.number(),
          count: z.number(),
        }),
      ),
      dailyExpenses: z.array(
        z.object({ date: z.string(), totalCents: z.number() }),
      ),
      dailyIncome: z.array(
        z.object({ date: z.string(), totalCents: z.number() }),
      ),
      incomeHistory: z.array(
        z.object({
          month: z.string(),
          totalCents: z.number(),
          count: z.number(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const { start, end } = monthRange(args.month);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.transactions)
        .where(
          and(
            eq(schema.transactions.status, "confirmed"),
            gte(schema.transactions.date, start),
            lt(schema.transactions.date, end),
          ),
        );
      let totalIncome = 0;
      let totalExpense = 0;
      const catMap = new Map<string, number>();
      const catCount = new Map<string, number>();
      const incMap = new Map<string, number>();
      const incCount = new Map<string, number>();
      let incomeCount = 0;
      let largestIncome: {
        merchant: string;
        category: string;
        amountCents: number;
        date: string;
      } | null = null;
      const dayMap = new Map<string, number>();
      const incDayMap = new Map<string, number>();
      const subMap = new Map<string, number>();
      const addSub = (category: string, subcategory: string, cents: number) => {
        const key = `${category}\u0000${subcategory}`;
        subMap.set(key, (subMap.get(key) ?? 0) + cents);
      };
      for (const r of rows) {
        if (r.type === "income") {
          totalIncome += r.amountCents;
          incomeCount += 1;
          incMap.set(r.category, (incMap.get(r.category) ?? 0) + r.amountCents);
          incCount.set(r.category, (incCount.get(r.category) ?? 0) + 1);
          incDayMap.set(r.date, (incDayMap.get(r.date) ?? 0) + r.amountCents);
          if (!largestIncome || r.amountCents > largestIncome.amountCents) {
            largestIncome = {
              merchant: r.merchant,
              category: r.category,
              amountCents: r.amountCents,
              date: r.date,
            };
          }
        } else if (r.type === "expense") {
          totalExpense += r.amountCents;
          catMap.set(r.category, (catMap.get(r.category) ?? 0) + r.amountCents);
          catCount.set(r.category, (catCount.get(r.category) ?? 0) + 1);
          dayMap.set(r.date, (dayMap.get(r.date) ?? 0) + r.amountCents);
        }
        if (r.type === "expense" || r.type === "income") {
          const items = parseLineItems(r.lineItems ?? "[]");
          if (items.length > 0) {
            for (const item of items) {
              addSub(r.category, item.subcategory || "未细分", item.amountCents);
            }
          } else {
            addSub(r.category, (r.subcategory ?? "") || "未细分", r.amountCents);
          }
        }
        // transfers: deliberately excluded from every total above
      }
      const pendingRows = await db
        .select()
        .from(schema.transactions)
        .where(
          and(
            eq(schema.transactions.status, "pending"),
            eq(schema.transactions.type, "expense"),
            gte(schema.transactions.date, start),
            lt(schema.transactions.date, end),
          ),
        );
      const pendingMap = new Map<
        string,
        { category: string; totalCents: number; count: number }
      >();
      for (const r of pendingRows) {
        const cur = pendingMap.get(r.category) ?? {
          category: r.category,
          totalCents: 0,
          count: 0,
        };
        cur.totalCents += r.amountCents;
        cur.count += 1;
        pendingMap.set(r.category, cur);
      }
      // Last 6 months of confirmed income ending at args.month, for
      // the income segment's monthly bars. Months with no income are
      // real zeros, never interpolated.
      const historyMonths: string[] = [];
      {
        const [hy = 1970, hm = 1] = args.month.split("-").map(Number);
        for (let i = 5; i >= 0; i--) {
          const d = new Date(hy, hm - 1 - i, 1);
          historyMonths.push(
            `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
          );
        }
      }
      const historyStart = monthRange(historyMonths[0] ?? args.month).start;
      const historyRows = await db
        .select()
        .from(schema.transactions)
        .where(
          and(
            eq(schema.transactions.status, "confirmed"),
            eq(schema.transactions.type, "income"),
            gte(schema.transactions.date, historyStart),
            lt(schema.transactions.date, end),
          ),
        );
      const incomeHistory = historyMonths.map((m) => {
        const inMonth = historyRows.filter((r) => r.date.startsWith(m));
        return {
          month: m,
          totalCents: inMonth.reduce((sum, r) => sum + r.amountCents, 0),
          count: inMonth.length,
        };
      });
      const budgetRows = await db.select().from(schema.budgets);
      const budgetSetting = await getSetting(ctx, "monthly_budget_cents");
      return {
        month: args.month,
        totalIncomeCents: totalIncome,
        totalExpenseCents: totalExpense,
        netCashFlowCents: totalIncome - totalExpense,
        monthlyBudgetCents:
          budgetSetting === null ? null : Number.parseInt(budgetSetting, 10),
        categoryBudgets: budgetRows.map((b) => ({
          category: b.category,
          limitCents: b.limitCents,
        })),
        // Categories/subcategories with confirmed activity stay listed
        // even when a refund pair nets them to zero (or below).
        byCategory: [...catMap.entries()]
          .map(([category, totalCents]) => ({ category, totalCents, count: catCount.get(category) ?? 0 }))
          .sort((a, b) => b.totalCents - a.totalCents),
        bySubcategory: [...subMap.entries()]
          .map(([key, totalCents]) => {
            const [category = "", subcategory = ""] = key.split("\u0000");
            return { category, subcategory, totalCents };
          })
          .sort((a, b) => b.totalCents - a.totalCents),
        incomeByCategory: [...incMap.entries()]
          .map(([category, totalCents]) => ({
            category,
            totalCents,
            count: incCount.get(category) ?? 0,
          }))
          .sort((a, b) => b.totalCents - a.totalCents),
        incomeCount,
        largestIncome,
        pendingByCategory: [...pendingMap.values()].sort(
          (a, b) => b.totalCents - a.totalCents,
        ),
        dailyExpenses: [...dayMap.entries()]
          .map(([date, totalCents]) => ({ date, totalCents }))
          .sort((a, b) => a.date.localeCompare(b.date)),
        dailyIncome: [...incDayMap.entries()]
          .map(([date, totalCents]) => ({ date, totalCents }))
          .sort((a, b) => a.date.localeCompare(b.date)),
        incomeHistory,
      };
    },
  }),

  getMerchantSummary: defineAction({
    description:
      "Merchant-dimension totals for one month and its calendar year, optionally filtered by a merchant/note/line-item search string: confirmed expense (net of negative-expense refunds), confirmed income, pending expense/income, and counts per merchant. This is how a multi-category merchant such as a club merchant totals for the month/year while its entries stay classified by content.",
    request: z.object({
      month: monthArg,
      query: z.string().max(120).default(""),
    }),
    response: z.object({
      month: z.string(),
      merchants: z.array(
        z.object({
          merchant: z.string(),
          monthExpenseCents: z.number(),
          monthIncomeCents: z.number(),
          monthPendingExpenseCents: z.number(),
          monthPendingIncomeCents: z.number(),
          monthCount: z.number(),
          monthPendingCount: z.number(),
          yearExpenseCents: z.number(),
          yearIncomeCents: z.number(),
          yearPendingExpenseCents: z.number(),
          yearPendingIncomeCents: z.number(),
          yearCount: z.number(),
          yearPendingCount: z.number(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const { start, end } = monthRange(args.month);
      const year = args.month.slice(0, 4);
      const yearStart = `${year}-01-01`;
      const yearEnd = `${Number.parseInt(year, 10) + 1}-01-01`;
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.transactions)
        .where(
          and(
            gte(schema.transactions.date, yearStart),
            lt(schema.transactions.date, yearEnd),
          ),
        );
      const q = args.query.trim().toLowerCase();
      type MerchantTotals = {
        merchant: string;
        monthExpenseCents: number;
        monthIncomeCents: number;
        monthPendingExpenseCents: number;
        monthPendingIncomeCents: number;
        monthCount: number;
        monthPendingCount: number;
        yearExpenseCents: number;
        yearIncomeCents: number;
        yearPendingExpenseCents: number;
        yearPendingIncomeCents: number;
        yearCount: number;
        yearPendingCount: number;
      };
      const byMerchant = new Map<string, MerchantTotals>();
      for (const r of rows) {
        if (r.type === "transfer") continue;
        if (
          q &&
          !r.merchant.toLowerCase().includes(q) &&
          !r.note.toLowerCase().includes(q) &&
          !parseLineItems(r.lineItems ?? "[]").some((i) =>
            i.name.toLowerCase().includes(q),
          )
        ) {
          continue;
        }
        const merchant = r.merchant.trim() || "未填写商户";
        const cur = byMerchant.get(merchant) ?? {
          merchant,
          monthExpenseCents: 0,
          monthIncomeCents: 0,
          monthPendingExpenseCents: 0,
          monthPendingIncomeCents: 0,
          monthCount: 0,
          monthPendingCount: 0,
          yearExpenseCents: 0,
          yearIncomeCents: 0,
          yearPendingExpenseCents: 0,
          yearPendingIncomeCents: 0,
          yearCount: 0,
          yearPendingCount: 0,
        };
        const inMonth = r.date >= start && r.date < end;
        if (r.status === "confirmed") {
          cur.yearCount += 1;
          if (inMonth) cur.monthCount += 1;
          if (r.type === "expense") {
            cur.yearExpenseCents += r.amountCents;
            if (inMonth) cur.monthExpenseCents += r.amountCents;
          } else {
            cur.yearIncomeCents += r.amountCents;
            if (inMonth) cur.monthIncomeCents += r.amountCents;
          }
        } else {
          cur.yearPendingCount += 1;
          if (inMonth) cur.monthPendingCount += 1;
          if (r.type === "expense") {
            cur.yearPendingExpenseCents += r.amountCents;
            if (inMonth) cur.monthPendingExpenseCents += r.amountCents;
          } else {
            cur.yearPendingIncomeCents += r.amountCents;
            if (inMonth) cur.monthPendingIncomeCents += r.amountCents;
          }
        }
        byMerchant.set(merchant, cur);
      }
      const merchants = [...byMerchant.values()]
        .filter(
          (m) =>
            m.monthCount > 0 ||
            m.monthPendingCount > 0 ||
            q !== "",
        )
        .sort(
          (a, b) =>
            Math.abs(b.monthExpenseCents + b.monthPendingExpenseCents) -
            Math.abs(a.monthExpenseCents + a.monthPendingExpenseCents),
        )
        .slice(0, 30);
      return { month: args.month, merchants };
    },
  }),

  getCategoryDetail: defineAction({
    description:
      "Category drill-down for one month: the category's confirmed total, its previous-month same-period total (previous month day 1 through the same elapsed day count, clamped to that month's length), its budget cap, per-subcategory totals with one entry per transaction behind them (a split receipt appears once per subcategory it touches, amountCents = that subcategory's line-item subtotal, txTotalCents = the whole transaction, tx carries the full receipt), and the category's pending transactions for the month (excluded from every total). Subcategory totals still sum line items exactly as before.",
    request: z.object({
      month: monthArg,
      category: z.string().min(1).max(40),
    }),
    response: z.object({
      category: z.string(),
      totalCents: z.number(),
      prevSamePeriodCents: z.number(),
      budgetCents: z.number().nullable(),
      subcategories: z.array(
        z.object({
          subcategory: z.string(),
          totalCents: z.number(),
          entries: z.array(
            z.object({
              key: z.string(),
              name: z.string(),
              note: z.string(),
              date: z.string(),
              merchant: z.string(),
              /** This transaction's subtotal inside this subcategory. */
              amountCents: z.number(),
              /** The whole transaction's amount (== amountCents when the
               * transaction sits in a single subcategory). */
              txTotalCents: z.number(),
              /** Receipt line-item count; 0 when there is no receipt. */
              itemCount: z.number(),
              /** Full transaction, so tapping the row opens its receipt. */
              tx: txOut,
            }),
          ),
        }),
      ),
      pending: z.array(
        z.object({
          id: z.number(),
          merchant: z.string(),
          amountCents: z.number(),
          date: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const { start, end } = monthRange(args.month);
      const [y = 1970, m = 1] = args.month.split("-").map(Number);
      const prevMonth =
        m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
      const prev = monthRange(prevMonth);
      const daysInPrev = new Date(y, m - 1, 0).getDate();
      const now = new Date();
      const isCurrent = now.getFullYear() === y && now.getMonth() + 1 === m;
      const elapsed = isCurrent
        ? now.getDate()
        : new Date(y, m - 1, 1) > now
          ? 0
          : new Date(y, m, 0).getDate();
      const cutoffDay = Math.min(elapsed, daysInPrev);
      const cutoff = `${prevMonth}-${String(Math.max(1, cutoffDay)).padStart(2, "0")}`;
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.transactions)
        .where(
          and(
            eq(schema.transactions.category, args.category),
            gte(schema.transactions.date, start),
            lt(schema.transactions.date, end),
          ),
        )
        .orderBy(
          desc(schema.transactions.date),
          desc(schema.transactions.time),
          desc(schema.transactions.id),
        );
      let totalCents = 0;
      type CategoryEntry = {
        key: string;
        name: string;
        note: string;
        date: string;
        merchant: string;
        amountCents: number;
        txTotalCents: number;
        itemCount: number;
        tx: TxOut;
      };
      const subMap = new Map<
        string,
        { totalCents: number; entries: CategoryEntry[] }
      >();
      const pending: {
        id: number;
        merchant: string;
        amountCents: number;
        date: string;
      }[] = [];
      const addEntry = (subcategory: string, entry: CategoryEntry) => {
        const bucket = subMap.get(subcategory) ?? {
          totalCents: 0,
          entries: [],
        };
        bucket.totalCents += entry.amountCents;
        bucket.entries.push(entry);
        subMap.set(subcategory, bucket);
      };
      for (const r of rows) {
        if (r.status === "pending") {
          pending.push({
            id: r.id,
            merchant: r.merchant,
            amountCents: r.amountCents,
            date: r.date,
          });
          continue;
        }
        if (r.type !== "expense" && r.type !== "income") continue;
        totalCents += r.amountCents;
        const items = parseLineItems(r.lineItems ?? "[]");
        // One row per transaction per subcategory it touches: a receipt
        // is never scattered item-by-item across the category page.
        // Bucket totals are unchanged — they still sum the same line
        // items, just grouped by transaction first. The full tx rides
        // along so tapping the row opens the whole receipt.
        const base = {
          // Title is always the short name (merchant, else the
          // category); the note travels separately so lists can show
          // it as one truncated small line instead of the headline.
          name: r.merchant || args.category,
          note: r.note,
          date: r.date,
          merchant: r.merchant,
          txTotalCents: r.amountCents,
          itemCount: items.length,
          tx: toTxOut(r),
        };
        if (items.length > 0) {
          const subtotalBySub = new Map<string, number>();
          for (const item of items) {
            const sub = item.subcategory || "未细分";
            subtotalBySub.set(
              sub,
              (subtotalBySub.get(sub) ?? 0) + item.amountCents,
            );
          }
          for (const [sub, subtotal] of subtotalBySub) {
            addEntry(sub, {
              ...base,
              key: `${r.id}-${sub}`,
              amountCents: subtotal,
            });
          }
        } else {
          addEntry((r.subcategory ?? "") || "未细分", {
            ...base,
            key: `${r.id}`,
            amountCents: r.amountCents,
          });
        }
      }
      let prevSamePeriodCents = 0;
      if (elapsed > 0) {
        const prevRows = await db
          .select()
          .from(schema.transactions)
          .where(
            and(
              eq(schema.transactions.status, "confirmed"),
              eq(schema.transactions.category, args.category),
              gte(schema.transactions.date, prev.start),
              lt(schema.transactions.date, prev.end),
            ),
          );
        for (const r of prevRows) {
          if (r.type !== "expense" && r.type !== "income") continue;
          if (r.date <= cutoff) prevSamePeriodCents += r.amountCents;
        }
      }
      const budgetRows = await db
        .select()
        .from(schema.budgets)
        .where(eq(schema.budgets.category, args.category))
        .limit(1);
      return {
        category: args.category,
        totalCents,
        prevSamePeriodCents,
        budgetCents: budgetRows[0]?.limitCents ?? null,
        subcategories: [...subMap.entries()]
          .map(([subcategory, v]) => ({
            subcategory,
            totalCents: v.totalCents,
            entries: v.entries.sort((a, b) => b.amountCents - a.amountCents),
          }))
          // Keep zero/negative buckets: a fully refunded pair must
          // remain visible as net $0 with both original entries.
          .sort((a, b) => b.totalCents - a.totalCents),
        pending,
      };
    },
  }),

  getSubcategoryDetail: defineAction({
    description:
      "Drill-down for one category + subcategory bucket in a month: the confirmed transactions that make up that bucket's total in getMonthOverview, each with only the line items belonging to the subcategory (transactions without line items appear whole). The returned totalCents always equals the bucket total shown in the overview.",
    request: z.object({
      month: monthArg,
      category: z.string().min(1).max(40),
      subcategory: z.string().min(1).max(40),
    }),
    response: z.object({
      category: z.string(),
      subcategory: z.string(),
      totalCents: z.number(),
      entries: z.array(
        z.object({
          id: z.number(),
          type: z.enum(TX_TYPES),
          date: z.string(),
          time: z.string().nullable(),
          merchant: z.string(),
          note: z.string(),
          amountCents: z.number(),
          subtotalCents: z.number(),
          items: z.array(lineItem),
        }),
      ),
    }),
    async handler(ctx, args) {
      const { start, end } = monthRange(args.month);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.transactions)
        .where(
          and(
            eq(schema.transactions.status, "confirmed"),
            eq(schema.transactions.category, args.category),
            gte(schema.transactions.date, start),
            lt(schema.transactions.date, end),
          ),
        )
        .orderBy(
          desc(schema.transactions.date),
          desc(schema.transactions.time),
          desc(schema.transactions.id),
        );
      // Mirror getMonthOverview's bucket rule exactly: a transaction with
      // line items contributes per item (an item with no subcategory counts
      // as 未细分); a transaction without line items contributes its whole
      // amount under its own subcategory (empty counts as 未细分).
      const entries: {
        id: number;
        type: TxType;
        date: string;
        time: string | null;
        merchant: string;
        note: string;
        amountCents: number;
        subtotalCents: number;
        items: LineItem[];
      }[] = [];
      let totalCents = 0;
      for (const r of rows) {
        if (r.type !== "expense" && r.type !== "income") continue;
        const items = parseLineItems(r.lineItems ?? "[]");
        if (items.length > 0) {
          const matched = items.filter(
            (i) => (i.subcategory || "未细分") === args.subcategory,
          );
          if (matched.length === 0) continue;
          const subtotalCents = matched.reduce(
            (s, i) => s + i.amountCents,
            0,
          );
          entries.push({
            id: r.id,
            type: r.type,
            date: r.date,
            time: r.time,
            merchant: r.merchant,
            note: r.note,
            amountCents: r.amountCents,
            subtotalCents,
            items: matched,
          });
          totalCents += subtotalCents;
        } else {
          const bucket = (r.subcategory ?? "") || "未细分";
          if (bucket !== args.subcategory) continue;
          entries.push({
            id: r.id,
            type: r.type,
            date: r.date,
            time: r.time,
            merchant: r.merchant,
            note: r.note,
            amountCents: r.amountCents,
            subtotalCents: r.amountCents,
            items: [],
          });
          totalCents += r.amountCents;
        }
      }
      return {
        category: args.category,
        subcategory: args.subcategory,
        totalCents,
        entries,
      };
    },
  }),

  setMonthlyBudget: defineAction({
    description:
      "Sets the total monthly budget in cents, or clears it (null) so the budget card shows its unset state.",
    request: z.object({
      amountCents: z.number().int().nonnegative().max(100_000_000_00).nullable(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      await setSetting(
        ctx,
        "monthly_budget_cents",
        args.amountCents === null ? null : String(args.amountCents),
      );
      ctx.invalidateQueries({ queryKeys: BUDGET_QUERY_KEYS });
      return { ok: true };
    },
  }),

  setCategoryBudget: defineAction({
    description:
      "Sets or clears (null) the monthly spending limit for one expense category. Any category in the live taxonomy can carry a cap, including user-created ones.",
    request: z.object({
      category: z.string().min(1).max(40),
      limitCents: z.number().int().positive().max(100_000_000_00).nullable(),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const tax = await loadTaxonomy(ctx);
      if (!taxCategoriesForType(tax, "expense").includes(args.category)) {
        throw new Error(`"${args.category}" is not an expense category`);
      }
      const db = ctx.db<typeof schema>();
      if (args.limitCents === null) {
        await db
          .delete(schema.budgets)
          .where(eq(schema.budgets.category, args.category));
      } else {
        await db
          .insert(schema.budgets)
          .values({ category: args.category, limitCents: args.limitCents })
          .onConflictDoUpdate({
            target: schema.budgets.category,
            set: { limitCents: args.limitCents },
          });
      }
      ctx.invalidateQueries({ queryKeys: BUDGET_QUERY_KEYS });
      return { ok: true };
    },
  }),

  getNetWorth: defineAction({
    description:
      "Net worth and account balances: every active account with its computed balance (opening balance plus confirmed transactions; for credit cards and charge accounts the balance is the total owed) and amount due on its latest statement. netWorthCents is cash + investment − credit card − liability, or null when no asset account exists yet — with only debts recorded, a negative headline would mislead, so callers show the liability subtotal instead.",
    request: z.object({}),
    response: z.object({
      netWorthCents: z.number().nullable(),
      cashCents: z.number(),
      investmentCents: z.number(),
      creditCardCents: z.number(),
      liabilityCents: z.number(),
      accounts: z.array(accountOut),
    }),
    async handler(ctx) {
      const accounts = await loadAccountsWithBalances(ctx);
      const sum = (kind: AccountKind) =>
        accounts
          .filter((a) => a.kind === kind)
          .reduce((s, a) => s + a.balanceCents, 0);
      const cash = sum("cash");
      const investment = sum("investment");
      const creditCard = sum("credit_card");
      const liability = sum("liability");
      const hasAssets = accounts.some(
        (a) => a.kind === "cash" || a.kind === "investment",
      );
      return {
        netWorthCents: hasAssets
          ? cash + investment - creditCard - liability
          : null,
        cashCents: cash,
        investmentCents: investment,
        creditCardCents: creditCard,
        liabilityCents: liability,
        accounts,
      };
    },
  }),

  getNetWorthHistory: defineAction({
    description:
      "Returns the recorded monthly net-worth snapshots (oldest first). Snapshots are only ever written by recordNetWorthSnapshot from the live computed net worth — months without a real reading simply do not appear.",
    request: z.object({}),
    response: z.object({
      snapshots: z.array(
        z.object({
          month: z.string(),
          netWorthCents: z.number(),
          recordedAt: z.string(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.netWorthSnapshots)
        .orderBy(asc(schema.netWorthSnapshots.month));
      return {
        snapshots: rows.map((r) => ({
          month: r.month,
          netWorthCents: r.netWorthCents,
          recordedAt: r.recordedAt.toISOString(),
        })),
      };
    },
  }),

  recordNetWorthSnapshot: defineAction({
    description:
      "Records (or refreshes) the current month's net-worth snapshot from the live computed net worth, so the history chart accumulates real readings from now on. Never writes any other month. With no asset account there is no net worth to record: writes nothing and returns netWorthCents null.",
    request: z.object({}),
    response: z.object({
      month: z.string(),
      netWorthCents: z.number().nullable(),
    }),
    async handler(ctx) {
      const accounts = await loadAccountsWithBalances(ctx);
      const sum = (kind: AccountKind) =>
        accounts
          .filter((a) => a.kind === kind)
          .reduce((s, a) => s + a.balanceCents, 0);
      const hasAssets = accounts.some(
        (a) => a.kind === "cash" || a.kind === "investment",
      );
      const now = new Date();
      const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      if (!hasAssets) return { month, netWorthCents: null };
      const netWorthCents =
        sum("cash") + sum("investment") - sum("credit_card") - sum("liability");
      const db = ctx.db<typeof schema>();
      await db
        .insert(schema.netWorthSnapshots)
        .values({ month, netWorthCents })
        .onConflictDoUpdate({
          target: schema.netWorthSnapshots.month,
          set: { netWorthCents, recordedAt: new Date() },
        });
      return { month, netWorthCents };
    },
  }),

  addAccount: defineAction({
    description:
      "Adds an account (cash, investment, credit card, or liability) with an opening balance in cents; for cards and charge accounts the opening balance is the amount owed as of openingDate, and only confirmed transactions effective after that day move the balance. Omit openingDate to count every confirmed transaction (the pre-payable-tracking behaviour).",
    request: z.object({
      name: z.string().trim().min(1).max(60),
      kind: z.enum(ACCOUNT_KINDS),
      openingBalanceCents: z.number().int().min(-100_000_000_00).max(100_000_000_00).default(0),
      openingDate: dateArg.nullable().default(null),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const result = await db
        .insert(schema.accounts)
        .values({
          name: args.name,
          kind: args.kind,
          openingBalanceCents: args.openingBalanceCents,
          openingDate: args.openingDate,
        })
        .returning({ id: schema.accounts.id });
      const inserted = result[0];
      if (!inserted) throw new Error("addAccount: insert returned no rows");
      ctx.invalidateQueries({ queryKeys: ACCOUNT_QUERY_KEYS });
      return { id: inserted.id };
    },
  }),

  calibrateAccount: defineAction({
    description:
      "Calibrates an account: adjusts its opening balance so the computed balance equals the real-world balance given, in cents.",
    request: z.object({
      id: z.number().int().positive(),
      balanceCents: z.number().int().min(-100_000_000_00).max(100_000_000_00),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      const accounts = await loadAccountsWithBalances(ctx);
      const target = accounts.find((a) => a.id === args.id);
      if (!target) throw new Error("Account not found");
      const rows = await db
        .select()
        .from(schema.accounts)
        .where(eq(schema.accounts.id, args.id))
        .limit(1);
      const row = rows[0];
      if (!row) throw new Error("Account not found");
      const newOpening =
        row.openingBalanceCents + (args.balanceCents - target.balanceCents);
      await db
        .update(schema.accounts)
        .set({ openingBalanceCents: newOpening })
        .where(eq(schema.accounts.id, args.id));
      ctx.invalidateQueries({ queryKeys: ACCOUNT_QUERY_KEYS });
      return { ok: true };
    },
  }),

  deleteAccount: defineAction({
    description:
      "Archives an account so it no longer appears in the account list or net worth; its transactions stay in the ledger.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.accounts)
        .set({ archived: 1 })
        .where(eq(schema.accounts.id, args.id));
      ctx.invalidateQueries({ queryKeys: ACCOUNT_QUERY_KEYS });
      return { ok: true };
    },
  }),

  getAccountPayables: defineAction({
    description:
      "Payable figures for every account, computed live from confirmed rows only: total owed (balanceCents for credit_card/liability; negative = prepaid), amount due on the latest statement (dueCents, 0 when covered or no statement), its dueDate, whether it is overdue, and the latest statement itself. Charges count as expenses the day they happen; paying a statement is a transfer and never counts as spending. Read-only.",
    request: z.object({}),
    response: z.object({
      asOf: z.string(),
      accounts: z.array(accountOut),
    }),
    async handler(ctx) {
      return {
        asOf: todayStr(),
        accounts: await loadAccountsWithBalances(ctx),
      };
    },
  }),

  recordStatement: defineAction({
    description:
      "Records an issued statement for a payable account (closing balance, due date, optional minimum due; omit minimumDueCents when the full balance is due). Re-recording the same account + statementDate updates that statement instead of duplicating it. The amount due is always computed from the latest statement minus confirmed payments posted after it. User-triggered from the web UI; not exposed to agents.",
    request: z.object({
      accountId: z.number().int().positive(),
      statementDate: dateArg,
      dueDate: dateArg,
      balanceCents: z.number().int().min(0).max(100_000_000_00),
      minimumDueCents: z
        .number()
        .int()
        .min(0)
        .max(100_000_000_00)
        .nullable()
        .default(null),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      await assertAccountsExist(ctx, [args.accountId]);
      const db = ctx.db<typeof schema>();
      const existing = await db
        .select()
        .from(schema.statements)
        .where(
          and(
            eq(schema.statements.accountId, args.accountId),
            eq(schema.statements.statementDate, args.statementDate),
          ),
        )
        .limit(1);
      const row = existing[0];
      if (row) {
        await db
          .update(schema.statements)
          .set({
            dueDate: args.dueDate,
            balanceCents: args.balanceCents,
            minimumDueCents: args.minimumDueCents,
          })
          .where(eq(schema.statements.id, row.id));
        ctx.invalidateQueries({ queryKeys: ACCOUNT_QUERY_KEYS });
        return { id: row.id };
      }
      const result = await db
        .insert(schema.statements)
        .values({
          accountId: args.accountId,
          statementDate: args.statementDate,
          dueDate: args.dueDate,
          balanceCents: args.balanceCents,
          minimumDueCents: args.minimumDueCents,
        })
        .returning({ id: schema.statements.id });
      const inserted = result[0];
      if (!inserted) throw new Error("recordStatement: insert returned no rows");
      ctx.invalidateQueries({ queryKeys: ACCOUNT_QUERY_KEYS });
      return { id: inserted.id };
    },
  }),

  attachTransactionsToAccount: defineAction({
    description:
      "Attaches existing transactions to an account (accountId null detaches), optionally stamping a postedDate for late-posting charges. This is how a month of club/card charges already in the ledger start counting toward that account's total owed; amounts, categories and statistics do not change. User-triggered from the web UI; not exposed to agents.",
    request: z.object({
      transactionIds: z.array(z.number().int().positive()).min(1).max(500),
      accountId: z.number().int().positive().nullable(),
      postedDate: dateArg.nullable().optional(),
    }),
    response: z.object({ updated: z.number() }),
    async handler(ctx, args) {
      await assertAccountsExist(ctx, [args.accountId]);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.transactions)
        .where(inArray(schema.transactions.id, args.transactionIds));
      if (rows.length !== new Set(args.transactionIds).size) {
        throw new Error("Some transactions do not exist");
      }
      // Re-attaching must not turn a transfer into a same-account or
      // destination-less one; validate every merged row before writing.
      for (const row of rows) {
        await assertTransferValid(ctx, {
          type: row.type,
          accountId: args.accountId,
          toAccountId: row.toAccountId,
        });
      }
      await db
        .update(schema.transactions)
        .set({
          accountId: args.accountId,
          ...(args.postedDate !== undefined
            ? { postedDate: args.postedDate }
            : {}),
        })
        .where(inArray(schema.transactions.id, args.transactionIds));
      ctx.invalidateQueries({ queryKeys: TX_QUERY_KEYS });
      return { updated: rows.length };
    },
  }),

  getSankey: defineAction({
    description:
      "Cash-flow Sankey data for one month: income categories flow into total income, then out to expense categories and to savings (or from savings when the month runs a deficit). Transfers never appear.",
    request: z.object({ month: monthArg }),
    response: z.object({
      nodes: z.array(z.object({ name: z.string() })),
      links: z.array(
        z.object({
          source: z.number(),
          target: z.number(),
          valueCents: z.number(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const { start, end } = monthRange(args.month);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.transactions)
        .where(
          and(
            eq(schema.transactions.status, "confirmed"),
            gte(schema.transactions.date, start),
            lt(schema.transactions.date, end),
          ),
        );
      const incMap = new Map<string, number>();
      const expMap = new Map<string, number>();
      let totalIncome = 0;
      let totalExpense = 0;
      for (const r of rows) {
        if (r.type === "income") {
          totalIncome += r.amountCents;
          incMap.set(r.category, (incMap.get(r.category) ?? 0) + r.amountCents);
        } else if (r.type === "expense") {
          totalExpense += r.amountCents;
          expMap.set(r.category, (expMap.get(r.category) ?? 0) + r.amountCents);
        }
      }
      const names: string[] = [];
      const index = new Map<string, number>();
      const node = (name: string): number => {
        const found = index.get(name);
        if (found !== undefined) return found;
        const i = names.length;
        names.push(name);
        index.set(name, i);
        return i;
      };
      const links: { source: number; target: number; valueCents: number }[] = [];
      const hub = node("本月现金流");
      for (const c of incMap.keys()) {
        const v = incMap.get(c) ?? 0;
        if (v > 0) links.push({ source: node(c), target: hub, valueCents: v });
      }
      for (const c of expMap.keys()) {
        const v = expMap.get(c) ?? 0;
        if (v > 0) {
          links.push({ source: hub, target: node(c), valueCents: v });
        } else if (v < 0) {
          // Refunds exceeded this category's spending this month: the
          // net refund flows back into cash flow, still not income.
          links.push({
            source: node(`${c} 退款`),
            target: hub,
            valueCents: -v,
          });
        }
      }
      const net = totalIncome - totalExpense;
      if (net > 0) {
        links.push({ source: hub, target: node("结余"), valueCents: net });
      } else if (net < 0) {
        links.push({
          source: node("动用储蓄"),
          target: hub,
          valueCents: -net,
        });
      }
      return {
        nodes: names.map((name) => ({ name })),
        links,
      };
    },
  }),

  listCategories: defineAction({
    description:
      "Lists the live category taxonomy: every active category with its display name, icon, color, order, type, whether it is one of the undeletable base categories, and its subcategories. This is the list the overview, budget caps, filters, and drill-downs are built from.",
    request: z.object({}),
    response: z.object({
      categories: z.array(
        z.object({
          name: z.string(),
          displayName: z.string(),
          icon: z.string(),
          color: z.string(),
          sort: z.number(),
          type: z.enum(TX_TYPES),
          isSystem: z.boolean(),
          subcategories: z.array(z.string()),
        }),
      ),
    }),
    async handler(ctx) {
      const tax = await loadTaxonomy(ctx);
      return {
        categories: tax.categories.map((c) => ({
          name: c.name,
          displayName: c.displayName,
          icon: c.icon,
          color: c.color,
          sort: c.sort,
          type: c.type,
          isSystem: c.isSystem === 1,
          subcategories: taxSubcategories(tax, c.name),
        })),
      };
    },
  }),

  createCategory: defineAction({
    description:
      "Creates a new category (expense by default) with the given display name; it immediately appears in the overview, budget caps, filters, and drill-downs and can carry a budget limit.",
    request: z.object({
      name: z.string().trim().min(1).max(40),
      type: z.enum(["expense", "income"]).default("expense"),
      icon: z.string().max(30).optional(),
      color: z.string().max(20).optional(),
    }),
    response: z.object({ ok: z.literal(true), name: z.string() }),
    async handler(
      ctx,
      args,
    ): Promise<{ ok: true; name: string }> {
      const tax = await loadTaxonomy(ctx);
      const clash = tax.categories.some(
        (c) => c.name === args.name || c.displayName === args.name,
      );
      if (clash) throw new Error(`分类「${args.name}」已经存在`);
      await ensureCategoryExists(ctx, tax, args.name, {
        icon: args.icon,
        color: args.color,
        type: args.type,
      });
      ctx.invalidateQueries({ queryKeys: TAXONOMY_QUERY_KEYS });
      return { ok: true, name: args.name };
    },
  }),

  renameCategory: defineAction({
    description:
      "Renames a category's display name. Only the display name changes — the canonical key on historical transactions is untouched, so statistics are unaffected. Base categories can be renamed this way even though they cannot be deleted.",
    request: z.object({
      category: z.string().min(1).max(40),
      displayName: z.string().trim().min(1).max(60),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const tax = await loadTaxonomy(ctx);
      const row = tax.byName.get(args.category);
      if (!row) throw new Error(`分类「${args.category}」不存在`);
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.categories)
        .set({ displayName: args.displayName })
        .where(eq(schema.categories.id, row.id));
      ctx.invalidateQueries({ queryKeys: TAXONOMY_QUERY_KEYS });
      return { ok: true };
    },
  }),

  mergeCategories: defineAction({
    description:
      "Merges one category into another of the same type: every transaction (and its line items, rules, and budget cap when the target has none) moves to the target, subcategories move over or fold into same-named ones, and the source category is archived. Statistics recompute from the migrated rows. Base categories cannot be merged away.",
    request: z.object({
      from: z.string().min(1).max(40),
      to: z.string().min(1).max(40),
    }),
    response: z.object({ ok: z.literal(true), migrated: z.number() }),
    async handler(
      ctx,
      args,
    ): Promise<{ ok: true; migrated: number }> {
      if (args.from === args.to) throw new Error("不能把分类合并到它自己");
      const tax = await loadTaxonomy(ctx);
      const fromRow = tax.byName.get(args.from);
      const toRow = tax.byName.get(args.to);
      if (!fromRow) throw new Error(`分类「${args.from}」不存在`);
      if (!toRow) throw new Error(`分类「${args.to}」不存在`);
      if (fromRow.isSystem === 1) {
        throw new Error("基础分类不能合并掉，只能改显示名");
      }
      if (fromRow.type !== toRow.type) {
        throw new Error("只能合并同类型的分类（支出并支出、收入并收入）");
      }
      const db = ctx.db<typeof schema>();
      const targetSubs = new Set(taxSubcategories(tax, args.to));
      const rows = await db
        .select()
        .from(schema.transactions)
        .where(eq(schema.transactions.category, args.from));
      for (const r of rows) {
        const items = parseLineItems(r.lineItems ?? "[]");
        const newItems = items.map((i) =>
          i.subcategory !== "" &&
          i.subcategory !== TAX_SUBCATEGORY &&
          !targetSubs.has(i.subcategory)
            ? { ...i, subcategory: "" }
            : i,
        );
        const newSub =
          (r.subcategory ?? "") !== "" &&
          !targetSubs.has(r.subcategory ?? "")
            ? ""
            : (r.subcategory ?? "");
        await db
          .update(schema.transactions)
          .set({
            category: args.to,
            subcategory: newSub,
            lineItems: JSON.stringify(newItems),
          })
          .where(eq(schema.transactions.id, r.id));
      }
      // Subcategory rows: move to the target unless the name exists there.
      const subRows = await db
        .select()
        .from(schema.subcategories)
        .where(eq(schema.subcategories.category, args.from));
      for (const s of subRows) {
        if (targetSubs.has(s.name)) {
          await db
            .delete(schema.subcategories)
            .where(eq(schema.subcategories.id, s.id));
        } else {
          await db
            .update(schema.subcategories)
            .set({ category: args.to })
            .where(eq(schema.subcategories.id, s.id));
        }
      }
      // Budget cap moves only when the target has none.
      const fromBudget = await db
        .select()
        .from(schema.budgets)
        .where(eq(schema.budgets.category, args.from))
        .limit(1);
      const toBudget = await db
        .select()
        .from(schema.budgets)
        .where(eq(schema.budgets.category, args.to))
        .limit(1);
      if (fromBudget[0] && !toBudget[0]) {
        await db
          .update(schema.budgets)
          .set({ category: args.to })
          .where(eq(schema.budgets.category, args.from));
      } else if (fromBudget[0]) {
        await db
          .delete(schema.budgets)
          .where(eq(schema.budgets.category, args.from));
      }
      // Learned rules follow the merge.
      const ruleRows = await db
        .select()
        .from(schema.classificationRules)
        .where(eq(schema.classificationRules.category, args.from));
      for (const r of ruleRows) {
        await db
          .update(schema.classificationRules)
          .set({
            category: args.to,
            subcategory: targetSubs.has(r.subcategory) ? r.subcategory : "",
          })
          .where(eq(schema.classificationRules.id, r.id));
      }
      await db
        .update(schema.categories)
        .set({ archived: 1 })
        .where(eq(schema.categories.id, fromRow.id));
      ctx.invalidateQueries({ queryKeys: TAXONOMY_QUERY_KEYS });
      return { ok: true, migrated: rows.length };
    },
  }),

  deleteCategory: defineAction({
    description:
      "Deletes a user-created category: its transactions move to Uncategorized (amounts and merchants untouched, so totals are preserved), its budget cap and learned rules for it are removed, and its subcategories go with it. Base categories cannot be deleted.",
    request: z.object({ category: z.string().min(1).max(40) }),
    response: z.object({ ok: z.literal(true), migrated: z.number() }),
    async handler(
      ctx,
      args,
    ): Promise<{ ok: true; migrated: number }> {
      const tax = await loadTaxonomy(ctx);
      const row = tax.byName.get(args.category);
      if (!row) throw new Error(`分类「${args.category}」不存在`);
      if (row.isSystem === 1) {
        throw new Error("基础分类不能删除，只能改显示名");
      }
      const db = ctx.db<typeof schema>();
      const moved = await db
        .update(schema.transactions)
        .set({ category: "Uncategorized", subcategory: "" })
        .where(eq(schema.transactions.category, args.category))
        .returning({ id: schema.transactions.id });
      await db
        .delete(schema.budgets)
        .where(eq(schema.budgets.category, args.category));
      await db
        .delete(schema.classificationRules)
        .where(eq(schema.classificationRules.category, args.category));
      await db
        .delete(schema.subcategories)
        .where(eq(schema.subcategories.category, args.category));
      await db
        .delete(schema.categories)
        .where(eq(schema.categories.id, row.id));
      ctx.invalidateQueries({ queryKeys: TAXONOMY_QUERY_KEYS });
      return { ok: true, migrated: moved.length };
    },
  }),

  createSubcategory: defineAction({
    description:
      "Adds a subcategory under an existing category; it is immediately available to classification, filters, and drill-downs.",
    request: z.object({
      category: z.string().min(1).max(40),
      name: z.string().trim().min(1).max(40),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const tax = await loadTaxonomy(ctx);
      if (!tax.byName.has(args.category)) {
        throw new Error(`分类「${args.category}」不存在`);
      }
      if (taxSubcategories(tax, args.category).includes(args.name)) {
        throw new Error(`小类「${args.name}」已经存在`);
      }
      await ensureSubcategoryExists(ctx, tax, args.category, args.name);
      ctx.invalidateQueries({ queryKeys: TAXONOMY_QUERY_KEYS });
      return { ok: true };
    },
  }),

  renameSubcategory: defineAction({
    description:
      "Renames a subcategory; every transaction and line item filed under the old name moves to the new name, so historical statistics follow the rename.",
    request: z.object({
      category: z.string().min(1).max(40),
      from: z.string().min(1).max(40),
      to: z.string().trim().min(1).max(40),
    }),
    response: z.object({ ok: z.literal(true), migrated: z.number() }),
    async handler(
      ctx,
      args,
    ): Promise<{ ok: true; migrated: number }> {
      const tax = await loadTaxonomy(ctx);
      const subs = taxSubcategories(tax, args.category);
      if (!subs.includes(args.from)) {
        throw new Error(`小类「${args.from}」不存在`);
      }
      if (subs.includes(args.to)) {
        throw new Error(`小类「${args.to}」已经存在，改名请用合并`);
      }
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.subcategories)
        .set({ name: args.to })
        .where(
          and(
            eq(schema.subcategories.category, args.category),
            eq(schema.subcategories.name, args.from),
          ),
        );
      const migrated = await migrateSubcategory(
        ctx,
        args.category,
        args.from,
        args.to,
      );
      ctx.invalidateQueries({ queryKeys: TAXONOMY_QUERY_KEYS });
      return { ok: true, migrated };
    },
  }),

  mergeSubcategories: defineAction({
    description:
      "Merges one subcategory into another in the same category: every transaction and line item under the source name moves to the target name and the source subcategory is removed.",
    request: z.object({
      category: z.string().min(1).max(40),
      from: z.string().min(1).max(40),
      to: z.string().min(1).max(40),
    }),
    response: z.object({ ok: z.literal(true), migrated: z.number() }),
    async handler(
      ctx,
      args,
    ): Promise<{ ok: true; migrated: number }> {
      if (args.from === args.to) throw new Error("不能把小类合并到它自己");
      const tax = await loadTaxonomy(ctx);
      const subs = taxSubcategories(tax, args.category);
      if (!subs.includes(args.from)) {
        throw new Error(`小类「${args.from}」不存在`);
      }
      if (!subs.includes(args.to)) {
        throw new Error(`小类「${args.to}」不存在`);
      }
      const migrated = await migrateSubcategory(
        ctx,
        args.category,
        args.from,
        args.to,
      );
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.subcategories)
        .where(
          and(
            eq(schema.subcategories.category, args.category),
            eq(schema.subcategories.name, args.from),
          ),
        );
      ctx.invalidateQueries({ queryKeys: TAXONOMY_QUERY_KEYS });
      return { ok: true, migrated };
    },
  }),

  deleteSubcategory: defineAction({
    description:
      "Deletes a subcategory: transactions and line items filed under it become unsubdivided (未细分) inside the same category; amounts and category totals do not change.",
    request: z.object({
      category: z.string().min(1).max(40),
      name: z.string().min(1).max(40),
    }),
    response: z.object({ ok: z.literal(true), migrated: z.number() }),
    async handler(
      ctx,
      args,
    ): Promise<{ ok: true; migrated: number }> {
      const tax = await loadTaxonomy(ctx);
      if (!taxSubcategories(tax, args.category).includes(args.name)) {
        throw new Error(`小类「${args.name}」不存在`);
      }
      const migrated = await migrateSubcategory(
        ctx,
        args.category,
        args.name,
        "",
      );
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.subcategories)
        .where(
          and(
            eq(schema.subcategories.category, args.category),
            eq(schema.subcategories.name, args.name),
          ),
        );
      ctx.invalidateQueries({ queryKeys: TAXONOMY_QUERY_KEYS });
      return { ok: true, migrated };
    },
  }),

  listMyRules: defineAction({
    description:
      "Lists everything the classifier has learned from the user ('what it remembers'): merchant rules, keyword rules, and line-item rules, each with where it files things and whether it came from a hand correction or an approval.",
    request: z.object({}),
    response: z.object({
      rules: z.array(
        z.object({
          id: z.number(),
          kind: z.enum(["merchant", "keyword", "item"]),
          pattern: z.string(),
          category: z.string(),
          subcategory: z.string(),
          source: z.string(),
          createdAt: z.number(),
        }),
      ),
    }),
    async handler(ctx) {
      const rules = await loadRules(ctx);
      return {
        rules: rules.all.map((r) => ({
          id: r.id,
          kind: r.kind,
          pattern: r.pattern,
          category: r.category,
          subcategory: r.subcategory,
          source: r.source,
          createdAt: r.createdAt.getTime(),
        })),
      };
    },
  }),

  deleteMyRule: defineAction({
    description:
      "Deletes one learned classification rule by id; the classifier stops applying it immediately (generic keyword rules and history still apply).",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.classificationRules)
        .where(eq(schema.classificationRules.id, args.id));
      ctx.invalidateQueries({ queryKeys: RULE_QUERY_KEYS });
      return { ok: true };
    },
  }),

  listCategoryProposals: defineAction({
    description:
      "Lists the pending category-housekeeping proposals waiting for the user's approval — and first generates fresh ones from the current ledger: historical Uncategorized entries that now classify confidently (reclassify), near-duplicate subcategories (merge), and repeated Uncategorized themes that deserve their own category (new_category). Generating never changes any transaction or category; only approval does.",
    request: z.object({}),
    response: z.object({
      proposals: z.array(
        z.object({
          id: z.number(),
          kind: z.enum([
            "new_category",
            "new_subcategory",
            "merge",
            "reclassify",
          ]),
          category: z.string(),
          proposedName: z.string(),
          proposedCategory: z.string(),
          proposedSubcategory: z.string(),
          txId: z.number().nullable(),
          reason: z.string(),
          createdAt: z.number(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const tax = await loadTaxonomy(ctx);
      const rules = await loadRules(ctx);
      await generateTidyProposals(ctx, tax, rules);
      const rows = await db
        .select()
        .from(schema.categoryProposals)
        .where(eq(schema.categoryProposals.status, "pending"))
        .orderBy(desc(schema.categoryProposals.id));
      return {
        proposals: rows.map((p) => ({
          id: p.id,
          kind: p.kind,
          category: p.category,
          proposedName: p.proposedName,
          proposedCategory: p.proposedCategory,
          proposedSubcategory: p.proposedSubcategory,
          txId: p.txId ?? null,
          reason: p.reason,
          createdAt: p.createdAt.getTime(),
        })),
      };
    },
  }),

  approveCategoryProposal: defineAction({
    description:
      "Approves one pending category proposal and applies exactly what it says: creates the new category/subcategory (and files a linked pending transaction under it), merges the subcategories, or reclassifies the one historical transaction named by the proposal (also learned as a rule). Nothing else is touched.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.categoryProposals)
        .where(eq(schema.categoryProposals.id, args.id))
        .limit(1);
      const p = rows[0];
      if (!p) throw new Error("Proposal not found");
      if (p.status !== "pending") return { ok: true };
      const tax = await loadTaxonomy(ctx);
      if (p.kind === "new_category") {
        await ensureCategoryExists(ctx, tax, p.proposedName, {
          icon: p.proposedIcon,
          color: p.proposedColor,
        });
        if (p.proposedSubcategory) {
          const fresh = await loadTaxonomy(ctx);
          await ensureSubcategoryExists(
            ctx,
            fresh,
            p.proposedName,
            p.proposedSubcategory,
          );
        }
        if (p.txId) {
          const txRows = await db
            .select()
            .from(schema.transactions)
            .where(eq(schema.transactions.id, p.txId))
            .limit(1);
          const tx = txRows[0];
          if (tx && tx.status === "pending") {
            await db
              .update(schema.transactions)
              .set({
                category: p.proposedName,
                subcategory: p.proposedSubcategory || (tx.subcategory ?? ""),
                proposedCategory: null,
                proposedSubcategory: null,
              })
              .where(eq(schema.transactions.id, tx.id));
          }
        } else {
          // A tidy proposal (no linked transaction) exists because
          // confirmed Uncategorized history clustered into this domain.
          // Approving files exactly those motivating rows under the new
          // category — nothing else is touched.
          const signal = DOMAIN_SIGNALS.find(
            (s) => s.kind === "category" && s.category === p.proposedName,
          );
          if (signal && signal.kind === "category") {
            const history = await db
              .select()
              .from(schema.transactions)
              .where(
                and(
                  eq(schema.transactions.status, "confirmed"),
                  eq(schema.transactions.type, "expense"),
                  eq(schema.transactions.category, "Uncategorized"),
                ),
              );
            for (const row of history) {
              if (parseLineItems(row.lineItems).length > 0) continue;
              const hay = `${row.merchant} ${row.note}`;
              if (!signal.keywords.some((k) => hay.includes(k))) continue;
              await db
                .update(schema.transactions)
                .set({
                  category: p.proposedName,
                  subcategory: p.proposedSubcategory || "",
                })
                .where(eq(schema.transactions.id, row.id));
              if (shouldLearnMerchantRule(row.merchant)) {
                await learnRule(
                  ctx,
                  "merchant",
                  row.merchant,
                  p.proposedName,
                  p.proposedSubcategory || "",
                  "approval",
                );
              }
            }
          }
        }
      } else if (p.kind === "new_subcategory") {
        await ensureSubcategoryExists(ctx, tax, p.category, p.proposedName);
        if (p.txId) {
          const txRows = await db
            .select()
            .from(schema.transactions)
            .where(eq(schema.transactions.id, p.txId))
            .limit(1);
          const tx = txRows[0];
          if (tx && tx.status === "pending" && tx.category === p.category) {
            await db
              .update(schema.transactions)
              .set({
                subcategory: p.proposedName,
                proposedCategory: null,
                proposedSubcategory: null,
              })
              .where(eq(schema.transactions.id, tx.id));
          }
        }
      } else if (p.kind === "merge") {
        const subs = taxSubcategories(tax, p.category);
        if (subs.includes(p.proposedName) && subs.includes(p.proposedCategory)) {
          await migrateSubcategory(
            ctx,
            p.category,
            p.proposedName,
            p.proposedCategory,
          );
          await db
            .delete(schema.subcategories)
            .where(
              and(
                eq(schema.subcategories.category, p.category),
                eq(schema.subcategories.name, p.proposedName),
              ),
            );
        }
      } else if (p.kind === "reclassify" && p.txId) {
        const txRows = await db
          .select()
          .from(schema.transactions)
          .where(eq(schema.transactions.id, p.txId))
          .limit(1);
        const tx = txRows[0];
        if (tx && tax.byName.has(p.proposedCategory)) {
          const sub = taxIsValidSubcategory(
            tax,
            p.proposedCategory,
            p.proposedSubcategory,
          )
            ? p.proposedSubcategory
            : "";
          await db
            .update(schema.transactions)
            .set({
              category: p.proposedCategory,
              subcategory: sub,
              // A Dining meal unifies the whole receipt's lines.
              ...(p.proposedCategory === "Dining" && sub !== ""
                ? {
                    lineItems: JSON.stringify(
                      parseLineItems(tx.lineItems ?? "[]").map((i) => ({
                        ...i,
                        subcategory: sub,
                      })),
                    ),
                  }
                : {}),
            })
            .where(eq(schema.transactions.id, tx.id));
          if (shouldLearnMerchantRule(tx.merchant)) {
            await learnRule(
              ctx,
              "merchant",
              tx.merchant,
              p.proposedCategory,
              sub,
              "correction",
            );
          }
        }
      }
      await db
        .update(schema.categoryProposals)
        .set({ status: "approved" })
        .where(eq(schema.categoryProposals.id, p.id));
      ctx.invalidateQueries({ queryKeys: TAXONOMY_QUERY_KEYS });
      return { ok: true };
    },
  }),

  rejectCategoryProposal: defineAction({
    description:
      "Rejects one pending category proposal without changing anything else; if it was attached to a pending transaction, the proposal badge is removed from that entry (the entry itself stays for normal review). A rejected new-category name is not proposed again.",
    request: z.object({ id: z.number().int().positive() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.categoryProposals)
        .where(eq(schema.categoryProposals.id, args.id))
        .limit(1);
      const p = rows[0];
      if (!p) throw new Error("Proposal not found");
      await db
        .update(schema.categoryProposals)
        .set({ status: "rejected" })
        .where(eq(schema.categoryProposals.id, p.id));
      if (p.txId) {
        const txRows = await db
          .select()
          .from(schema.transactions)
          .where(eq(schema.transactions.id, p.txId))
          .limit(1);
        const tx = txRows[0];
        if (tx && tx.status === "pending") {
          await db
            .update(schema.transactions)
            .set({ proposedCategory: null, proposedSubcategory: null })
            .where(eq(schema.transactions.id, tx.id));
        }
      }
      ctx.invalidateQueries({ queryKeys: PROPOSAL_QUERY_KEYS });
      return { ok: true };
    },
  }),
} satisfies ActionsModule;

// Re-exported so client code can import the taxonomy from one place.
export { ALL_CATEGORIES, SUBCATEGORIES, TAX_SUBCATEGORY, TRANSFER_CATEGORY };
