import { and, asc, desc, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import {
  ACCOUNT_KINDS, CATEGORY_SEED, NEW_CATEGORY_COLORS, TAX_SUBCATEGORY, TX_TYPES,
  daysInMonth, isAssetKind, normalizeRefundAmount, type TxType,
} from "../../../../packages/core/src/index";
import type { LedgerDb } from "./db";
import {
  accounts, budgets, categories, classificationRules, computeTransactionFingerprint,
  netWorthSnapshots, settings, subcategories, transactions,
} from "./schema";

const ok = { ok: true } as const;
const maxCents = 100_000_000_00;
const cents = z.number().int().min(-maxCents).max(maxCents);
const idArg = z.number().int().positive();
const categoryArg = z.string().min(1).max(40);
const nameArg = z.string().trim().min(1).max(40);
const monthArg = z.string().regex(/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/);
const dateArg = z.iso.date().refine((date) => !date.startsWith("0000-"));
const itemArg = z.object({
  name: z.string().min(1).max(120),
  subcategory: z.string().max(40).default(""),
  quantity: z.number().positive().max(100_000).optional(),
  unitPriceCents: cents.nonnegative().optional(),
  amountCents: cents,
});
const transactionArg = z.object({
  type: z.enum(TX_TYPES),
  amountCents: cents.refine((value) => value !== 0, "Amount must not be zero"),
  isRefund: z.boolean().optional(),
  refund: z.boolean().optional(),
  category: categoryArg,
  subcategory: z.string().max(40),
  lineItems: z.array(itemArg).max(200),
  merchant: z.string().max(120),
  note: z.string().max(500),
  accountId: idArg.nullable(),
  toAccountId: idArg.nullable(),
  date: dateArg,
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  originRef: z.string().nullable(),
});
const addTransactionArg = transactionArg.extend({
  subcategory: transactionArg.shape.subcategory.default(""),
  lineItems: transactionArg.shape.lineItems.default([]),
  merchant: transactionArg.shape.merchant.default(""),
  note: transactionArg.shape.note.default(""),
  accountId: transactionArg.shape.accountId.default(null),
  toAccountId: transactionArg.shape.toAccountId.default(null),
  time: transactionArg.shape.time.default(null),
  originRef: transactionArg.shape.originRef.default(null),
  status: z.enum(["confirmed", "pending"]).default("confirmed"),
});
const updateTransactionArg = transactionArg.partial().extend({ id: idArg });

function parseLineItems(raw: string): z.output<typeof itemArg>[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.flatMap((item: unknown) => {
    const result = itemArg.safeParse(item);
    return result.success ? [result.data] : [];
  });
}

function requireCategory({ db }: LedgerDb, name: string, type?: TxType) {
  const row = db.select().from(categories)
    .where(and(eq(categories.name, name), eq(categories.archived, 0))).get();
  if (!row || (type && row.type !== type)) throw new Error(`无效分类「${name}」`);
  return row;
}

function listSubcategoryNames({ db }: LedgerDb, category: string) {
  return db.select({ name: subcategories.name }).from(subcategories)
    .where(eq(subcategories.category, category))
    .orderBy(asc(subcategories.sort), asc(subcategories.id)).all().map((row) => row.name);
}

function transactionValues(ledger: LedgerDb, input: z.output<typeof transactionArg>) {
  const { isRefund, refund, ...fields } = input;
  const normalized = normalizeRefundAmount({ ...fields, isRefund, refund });
  const { amountCents, lineItems } = normalized;

  requireCategory(ledger, fields.category, fields.type);
  const subs = listSubcategoryNames(ledger, fields.category);
  const validSubcategory = (name: string) => name === "" || subs.includes(name);
  if (!validSubcategory(fields.subcategory)) throw new Error("无效小类");
  if (lineItems.some((item) =>
    item.subcategory !== TAX_SUBCATEGORY && !validSubcategory(item.subcategory)
  )) throw new Error("无效明细小类");

  if (lineItems.length > 0 &&
    lineItems.reduce((sum, item) => sum + item.amountCents, 0) !== amountCents
  ) throw new Error("明细金额合计必须等于交易金额");

  if (fields.type === "transfer") {
    if (fields.toAccountId === null) throw new Error("转账需要转入账户");
    if (fields.accountId === fields.toAccountId) throw new Error("转入和转出账户不能相同");
  }
  return {
    ...fields,
    toAccountId: fields.type === "transfer" ? fields.toAccountId : null,
    amountCents,
    lineItems: JSON.stringify(lineItems),
    fingerprint: computeTransactionFingerprint({ ...fields, amountCents }),
    updatedAt: new Date(),
  };
}

export function addTransaction(ledger: LedgerDb, input: z.input<typeof addTransactionArg>) {
  const { status, ...args } = addTransactionArg.parse(input);
  return ledger.raw.transaction(() => {
    const values = transactionValues(ledger, args);
    return ledger.db.insert(transactions).values({ ...values, status, source: "manual" })
      .returning({ id: transactions.id }).get()!;
  });
}

export function updateTransaction(ledger: LedgerDb, input: z.input<typeof updateTransactionArg>) {
  const { id, ...patch } = updateTransactionArg.parse(input);
  return ledger.raw.transaction(() => {
    const { db } = ledger;
    const current = db.select().from(transactions).where(eq(transactions.id, id)).get();
    if (!current) throw new Error("Transaction not found");
    const next = {
      ...current,
      ...patch,
      lineItems: patch.lineItems ?? parseLineItems(current.lineItems),
    };
    const values = transactionValues(ledger, transactionArg.parse(next));
    db.update(transactions).set(values).where(eq(transactions.id, id)).run();
    return ok;
  });
}

export function deleteTransaction({ db }: LedgerDb, input: { id: number }) {
  db.delete(transactions).where(eq(transactions.id, idArg.parse(input.id))).run();
  return ok;
}

const flowArg = z.object({
  month: monthArg,
  date: dateArg.nullable().optional(),
  type: z.enum(TX_TYPES).nullable().optional(),
  category: z.string().max(40).nullable().optional(),
  subcategory: z.string().max(40).nullable().optional(),
  query: z.string().max(120).default(""),
});

function monthConditions(month: string) {
  return [
    gte(transactions.date, `${month}-01`),
    lte(transactions.date, `${month}-31`),
  ];
}

export function listFlow(ledger: LedgerDb, input: z.input<typeof flowArg>) {
  const { month, date, type, category, subcategory, query } = flowArg.parse(input);
  const conditions = monthConditions(month);
  if (date) conditions.push(eq(transactions.date, date));
  if (type) conditions.push(eq(transactions.type, type));
  if (category) conditions.push(eq(transactions.category, category));

  const rows = ledger.db.select({
    id: transactions.id,
    type: transactions.type,
    amountCents: transactions.amountCents,
    category: transactions.category,
    subcategory: transactions.subcategory,
    lineItems: transactions.lineItems,
    merchant: transactions.merchant,
    note: transactions.note,
    accountId: transactions.accountId,
    toAccountId: transactions.toAccountId,
    date: transactions.date,
    time: transactions.time,
    status: transactions.status,
    source: transactions.source,
    suggestionConfidence: transactions.suggestionConfidence,
    suggestionNote: transactions.suggestionNote,
    proposedCategory: transactions.proposedCategory,
    proposedSubcategory: transactions.proposedSubcategory,
  }).from(transactions).where(and(...conditions))
    .orderBy(desc(transactions.date), desc(transactions.time), desc(transactions.id)).all();

  const term = query.trim().toLowerCase();
  const displayNames = term
    ? new Map(listCategories(ledger).categories.map((row) => [row.name, row.displayName]))
    : new Map<string, string>();
  const items = rows.map((row) => ({ ...row, lineItems: parseLineItems(row.lineItems) }))
    .filter((row) => {
      if (subcategory === "__none__") {
        return row.subcategory === "" && row.lineItems.every((item) => item.subcategory === "");
      }
      return !subcategory || row.subcategory === subcategory ||
        row.lineItems.some((item) => item.subcategory === subcategory);
    })
    .filter((row) => !term || [
      row.merchant, row.note, row.category, row.subcategory,
      displayNames.get(row.category), CATEGORY_SEED[row.category]?.displayName,
      ...row.lineItems.map((item) => item.name),
    ].some((value) => value?.toLowerCase().includes(term)));
  return { items };
}

export function computeConfirmedDayTotals(items: readonly Pick<
  typeof transactions.$inferSelect, "date" | "status" | "type" | "amountCents"
>[]) {
  const totals = new Map<string, { date: string; incomeCents: number; expenseCents: number }>();
  for (const row of items) {
    if (row.status !== "confirmed" || row.type === "transfer") continue;
    const day = totals.get(row.date) ?? { date: row.date, incomeCents: 0, expenseCents: 0 };
    if (row.type === "income") day.incomeCents += row.amountCents;
    else day.expenseCents += row.amountCents;
    totals.set(row.date, day);
  }
  return [...totals.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function formatLocalDate(date: Date, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)!.value;
  return `${part("year").padStart(4, "0")}-${part("month")}-${part("day")}`;
}

export function formatLocalMonth(date: Date, timeZone?: string): string {
  return formatLocalDate(date, timeZone).slice(0, 7);
}

const MONTHLY_BUDGET_KEY = "monthly_budget_cents";
type CalendarOptions = { now?: Date; timeZone?: string };

function addTotal(map: Map<string, number>, key: string, amountCents: number) {
  map.set(key, (map.get(key) ?? 0) + amountCents);
}

function categoryTotals(totals: Map<string, number>) {
  return [...totals].map(([category, totalCents]) => ({ category, totalCents }));
}

export function getMonthOverview(
  { db }: LedgerDb, input: { month: string } & CalendarOptions,
) {
  const month = monthArg.parse(input.month);
  const rows = db.select().from(transactions)
    .where(and(...monthConditions(month))).orderBy(asc(transactions.id)).all();
  let totalIncomeCents = 0;
  let totalExpenseCents = 0;
  const income = new Map<string, number>();
  const expenses = new Map<string, number>();
  const dailyExpenses = new Map<string, number>();
  const dailyIncome = new Map<string, number>();
  const subs = new Map<string, Map<string, number>>();
  const pending = new Map<string, { category: string; totalCents: number; count: number }>();

  for (const row of rows) {
    if (row.status === "pending") {
      if (row.type === "expense") {
        const entry = pending.get(row.category) ?? {
          category: row.category, totalCents: 0, count: 0,
        };
        entry.totalCents += row.amountCents;
        entry.count++;
        pending.set(row.category, entry);
      }
      continue;
    }
    if (row.type === "transfer") continue;

    if (row.type === "income") {
      totalIncomeCents += row.amountCents;
      addTotal(income, row.category, row.amountCents);
      addTotal(dailyIncome, row.date, row.amountCents);
    } else {
      totalExpenseCents += row.amountCents;
      addTotal(expenses, row.category, row.amountCents);
      addTotal(dailyExpenses, row.date, row.amountCents);
    }
    const grouped = subs.get(row.category) ?? new Map<string, number>();
    const items = parseLineItems(row.lineItems);
    if (items.length > 0) {
      for (const item of items) {
        addTotal(grouped, item.subcategory || "未细分", item.amountCents);
      }
    } else {
      addTotal(grouped, row.subcategory || "未细分", row.amountCents);
    }
    subs.set(row.category, grouped);
  }

  const categoryBudgets = db.select({ category: budgets.category, limitCents: budgets.limitCents })
    .from(budgets).orderBy(asc(budgets.id)).all();
  const budget = db.select({ value: settings.value }).from(settings)
    .where(eq(settings.key, MONTHLY_BUDGET_KEY)).get();
  const monthlyBudgetCents = budget ? Number.parseInt(budget.value, 10) : null;
  const today = formatLocalDate(input.now ?? new Date(), input.timeZone);
  const daysLeft = Math.max(1, daysInMonth(month) - Number(today.slice(8)));
  const dailyRemainingCents = monthlyBudgetCents !== null && today.slice(0, 7) === month
    ? Math.floor(Math.max(0, monthlyBudgetCents - totalExpenseCents) / daysLeft)
    : null;
  const descendingTotal = (a: { totalCents: number }, b: { totalCents: number }) =>
    b.totalCents - a.totalCents;
  const dayTotals = (map: Map<string, number>) => [...map]
    .map(([date, totalCents]) => ({ date, totalCents }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return {
    month,
    totalIncomeCents,
    totalExpenseCents,
    netCashFlowCents: totalIncomeCents - totalExpenseCents,
    monthlyBudgetCents,
    dailyRemainingCents,
    categoryBudgets,
    byCategory: categoryTotals(expenses).sort(descendingTotal),
    bySubcategory: [...subs].flatMap(([category, grouped]) =>
      [...grouped].map(([subcategory, totalCents]) => ({ category, subcategory, totalCents }))
    ).sort(descendingTotal),
    incomeByCategory: categoryTotals(income),
    pendingByCategory: [...pending.values()].sort(descendingTotal),
    dailyExpenses: dayTotals(dailyExpenses),
    dailyIncome: dayTotals(dailyIncome),
  };
}

export function setMonthlyBudget({ db }: LedgerDb, input: { amountCents: number | null }) {
  const amount = cents.nonnegative().nullable().parse(input.amountCents);
  if (amount === null) {
    db.delete(settings).where(eq(settings.key, MONTHLY_BUDGET_KEY)).run();
  } else {
    const value = String(amount);
    db.insert(settings).values({ key: MONTHLY_BUDGET_KEY, value })
      .onConflictDoUpdate({ target: settings.key, set: { value } }).run();
  }
  return ok;
}

const categoryBudgetArg = z.object({ category: categoryArg, limitCents: cents.positive().nullable() });

export function setCategoryBudget(ledger: LedgerDb, input: z.input<typeof categoryBudgetArg>) {
  const { category, limitCents } = categoryBudgetArg.parse(input);
  return ledger.raw.transaction(() => {
    const { db } = ledger;
    requireCategory(ledger, category, "expense");
    if (limitCents === null) {
      db.delete(budgets).where(eq(budgets.category, category)).run();
    } else {
      db.insert(budgets).values({ category, limitCents })
        .onConflictDoUpdate({ target: budgets.category, set: { limitCents } }).run();
    }
    return ok;
  });
}

export function getNetWorth({ db }: LedgerDb) {
  const active = db.select().from(accounts).where(eq(accounts.archived, 0))
    .orderBy(asc(accounts.id)).all();
  const confirmed = db.select({
    type: transactions.type,
    amountCents: transactions.amountCents,
    accountId: transactions.accountId,
    toAccountId: transactions.toAccountId,
  }).from(transactions).where(eq(transactions.status, "confirmed")).all();

  const deltas = new Map<number, number>();
  const addDelta = (id: number, delta: number) => {
    deltas.set(id, (deltas.get(id) ?? 0) + delta);
  };
  for (const row of confirmed) {
    if (row.accountId !== null) {
      addDelta(row.accountId, row.type === "income" ? row.amountCents : -row.amountCents);
    }
    if (row.type === "transfer" && row.toAccountId !== null && row.toAccountId !== row.accountId) {
      addDelta(row.toAccountId, row.amountCents);
    }
  }
  const balances = active.map((account) => {
    const delta = deltas.get(account.id) ?? 0;
    return {
      id: account.id,
      name: account.name,
      kind: account.kind,
      balanceCents: account.openingBalanceCents + (isAssetKind(account.kind) ? delta : -delta),
    };
  });

  const totals = { cash: 0, investment: 0, credit_card: 0, liability: 0 };
  for (const account of balances) totals[account.kind] += account.balanceCents;
  return {
    netWorthCents: totals.cash + totals.investment - totals.credit_card - totals.liability,
    cashCents: totals.cash,
    investmentCents: totals.investment,
    creditCardCents: totals.credit_card,
    liabilityCents: totals.liability,
    accounts: balances,
  };
}

export function getNetWorthHistory({ db }: LedgerDb) {
  const snapshots = db.select({
    month: netWorthSnapshots.month,
    netWorthCents: netWorthSnapshots.netWorthCents,
  }).from(netWorthSnapshots).orderBy(asc(netWorthSnapshots.month)).all();
  return { snapshots };
}

export function recordNetWorthSnapshot(ledger: LedgerDb, options: CalendarOptions = {}) {
  const recordedAt = options.now ?? new Date();
  const month = formatLocalMonth(recordedAt, options.timeZone);
  return ledger.raw.transaction(() => {
    const { netWorthCents } = getNetWorth(ledger);
    ledger.db.insert(netWorthSnapshots).values({ month, netWorthCents, recordedAt })
      .onConflictDoUpdate({
        target: netWorthSnapshots.month,
        set: { netWorthCents, recordedAt },
      }).run();
    return { month, netWorthCents };
  });
}

const accountArg = z.object({
  name: z.string().trim().min(1).max(60),
  kind: z.enum(ACCOUNT_KINDS),
  openingBalanceCents: cents.default(0),
});

export function addAccount({ db }: LedgerDb, input: z.input<typeof accountArg>) {
  return db.insert(accounts).values(accountArg.parse(input))
    .returning({ id: accounts.id }).get()!;
}

const calibrateArg = z.object({ id: idArg, balanceCents: cents });

export function calibrateAccount(ledger: LedgerDb, input: z.input<typeof calibrateArg>) {
  const { id, balanceCents } = calibrateArg.parse(input);
  return ledger.raw.transaction(() => {
    const { db } = ledger;
    const account = getNetWorth(ledger).accounts.find((row) => row.id === id);
    if (!account) throw new Error("Account not found");
    const row = db.select({ opening: accounts.openingBalanceCents })
      .from(accounts).where(eq(accounts.id, id)).get()!;
    db.update(accounts).set({ openingBalanceCents: row.opening + balanceCents - account.balanceCents })
      .where(eq(accounts.id, id)).run();
    return ok;
  });
}

export function deleteAccount({ db }: LedgerDb, input: { id: number }) {
  db.update(accounts).set({ archived: 1 }).where(eq(accounts.id, idArg.parse(input.id))).run();
  return ok;
}

export function listCategories({ db }: LedgerDb) {
  const rows = db.select().from(categories).where(eq(categories.archived, 0))
    .orderBy(asc(categories.sort), asc(categories.id)).all();
  const subs = new Map<string, string[]>();
  for (const row of db.select().from(subcategories)
    .orderBy(asc(subcategories.sort), asc(subcategories.id)).all()) {
    const names = subs.get(row.category) ?? [];
    names.push(row.name);
    subs.set(row.category, names);
  }
  return {
    categories: rows.map(({ name, displayName, icon, color, sort, type, isSystem }) => ({
      name, displayName, icon, color, sort, type,
      isSystem: isSystem === 1,
      subcategories: subs.get(name) ?? [],
    })),
  };
}

const createCategoryArg = z.object({
  name: nameArg,
  type: z.enum(["expense", "income"]).default("expense"),
  icon: z.string().max(30).optional(),
  color: z.string().max(20).optional(),
});

function categoryColor(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) hash = (hash * 31 + name.charCodeAt(i)) | 0;
  return NEW_CATEGORY_COLORS[Math.abs(hash) % NEW_CATEGORY_COLORS.length] ?? "#8E8E93";
}

export function createCategory(ledger: LedgerDb, input: z.input<typeof createCategoryArg>) {
  const args = createCategoryArg.parse(input);
  return ledger.raw.transaction(() => {
    const { categories: existing } = listCategories(ledger);
    if (existing.some((row) => row.name === args.name || row.displayName === args.name)) {
      throw new Error(`分类「${args.name}」已经存在`);
    }
    if (ledger.db.select({ id: categories.id }).from(categories)
      .where(eq(categories.name, args.name)).get()) {
      throw new Error(`分类「${args.name}」已存在或已归档`);
    }
    ledger.db.insert(categories).values({
      ...args,
      displayName: args.name,
      color: args.color ?? categoryColor(args.name),
      sort: existing.reduce((max, row) => Math.max(max, row.sort), 0) + 1,
    }).run();
    return { ...ok, name: args.name };
  });
}

const renameCategoryArg = z.object({
  category: categoryArg, displayName: z.string().trim().min(1).max(60),
});

export function renameCategory(ledger: LedgerDb, input: z.input<typeof renameCategoryArg>) {
  const { category, displayName } = renameCategoryArg.parse(input);
  return ledger.raw.transaction(() => {
    const row = requireCategory(ledger, category);
    ledger.db.update(categories).set({ displayName }).where(eq(categories.id, row.id)).run();
    return ok;
  });
}

const mergeCategoriesArg = z.object({ from: categoryArg, to: categoryArg });

export function mergeCategories(ledger: LedgerDb, input: z.input<typeof mergeCategoriesArg>) {
  const { from, to } = mergeCategoriesArg.parse(input);
  if (from === to) throw new Error("不能把分类合并到它自己");

  return ledger.raw.transaction(() => {
    const { db } = ledger;
    const source = requireCategory(ledger, from);
    requireCategory(ledger, to, source.type);
    if (source.isSystem === 1) throw new Error("基础分类不能合并");
    const targetSubs = new Set(listSubcategoryNames(ledger, to));
    const rows = db.select().from(transactions).where(eq(transactions.category, from)).all();
    for (const row of rows) {
      const items = parseLineItems(row.lineItems).map((item) => ({
        ...item,
        subcategory: targetSubs.has(item.subcategory) || item.subcategory === TAX_SUBCATEGORY
          ? item.subcategory : "",
      }));
      db.update(transactions).set({
        category: to,
        subcategory: targetSubs.has(row.subcategory) ? row.subcategory : "",
        lineItems: JSON.stringify(items),
        updatedAt: new Date(),
      }).where(eq(transactions.id, row.id)).run();
    }
    const sourceSubs = db.select().from(subcategories).where(eq(subcategories.category, from)).all();
    for (const row of sourceSubs) {
      if (targetSubs.has(row.name)) {
        db.delete(subcategories).where(eq(subcategories.id, row.id)).run();
      } else {
        db.update(subcategories).set({ category: to }).where(eq(subcategories.id, row.id)).run();
      }
    }
    if (db.select({ id: budgets.id }).from(budgets).where(eq(budgets.category, to)).get()) {
      db.delete(budgets).where(eq(budgets.category, from)).run();
    } else {
      db.update(budgets).set({ category: to }).where(eq(budgets.category, from)).run();
    }
    const rules = db.select().from(classificationRules)
      .where(eq(classificationRules.category, from)).all();
    for (const rule of rules) {
      db.update(classificationRules).set({
        category: to, subcategory: targetSubs.has(rule.subcategory) ? rule.subcategory : "",
      }).where(eq(classificationRules.id, rule.id)).run();
    }
    db.update(categories).set({ archived: 1 }).where(eq(categories.id, source.id)).run();
    return { ...ok, migrated: rows.length };
  });
}

export function deleteCategory(ledger: LedgerDb, input: { category: string }) {
  const category = categoryArg.parse(input.category);
  return ledger.raw.transaction(() => {
    const { db } = ledger;
    const row = requireCategory(ledger, category);
    if (row.isSystem === 1) throw new Error("基础分类不能删除");
    const fallback = row.type === "income" ? "Other Income" : "Uncategorized";
    const moved = db.select({ id: transactions.id, lineItems: transactions.lineItems })
      .from(transactions).where(eq(transactions.category, category)).all();
    const updatedAt = new Date();
    for (const tx of moved) {
      const items = parseLineItems(tx.lineItems).map((item) =>
        item.subcategory === TAX_SUBCATEGORY ? item : { ...item, subcategory: "" }
      );
      db.update(transactions).set({
        category: fallback, subcategory: "", lineItems: JSON.stringify(items), updatedAt,
      }).where(eq(transactions.id, tx.id)).run();
    }
    db.delete(budgets).where(eq(budgets.category, category)).run();
    db.delete(classificationRules).where(eq(classificationRules.category, category)).run();
    db.delete(subcategories).where(eq(subcategories.category, category)).run();
    db.delete(categories).where(eq(categories.id, row.id)).run();
    return { ...ok, migrated: moved.length };
  });
}

const subcategoryArg = z.object({ category: categoryArg, name: nameArg });

export function createSubcategory(ledger: LedgerDb, input: z.input<typeof subcategoryArg>) {
  const { category, name } = subcategoryArg.parse(input);
  return ledger.raw.transaction(() => {
    requireCategory(ledger, category);
    const subs = listSubcategoryNames(ledger, category);
    if (subs.includes(name)) throw new Error(`小类「${name}」已经存在`);
    ledger.db.insert(subcategories).values({ category, name, sort: subs.length + 1 }).run();
    return ok;
  });
}

function changeSubcategory(
  ledger: LedgerDb, category: string, from: string, to: string, mode: "rename" | "merge" | "delete",
) {
  return ledger.raw.transaction(() => {
    const { db } = ledger;
    requireCategory(ledger, category);
    const names = listSubcategoryNames(ledger, category);
    if (!names.includes(from)) throw new Error(`小类「${from}」不存在`);
    if (from === to) throw new Error("不能把小类改成相同的名称");
    if (mode === "rename" && names.includes(to)) throw new Error(`小类「${to}」已经存在`);
    if (mode === "merge" && !names.includes(to)) throw new Error(`小类「${to}」不存在`);

    const filter = and(eq(subcategories.category, category), eq(subcategories.name, from));
    if (mode === "rename") {
      db.update(subcategories).set({ name: to }).where(filter).run();
    } else {
      db.delete(subcategories).where(filter).run();
    }

    let migrated = 0;
    const rows = db.select().from(transactions).where(eq(transactions.category, category)).all();
    for (const row of rows) {
      const items = parseLineItems(row.lineItems);
      if (row.subcategory !== from && !items.some((item) => item.subcategory === from)) continue;
      db.update(transactions).set({
        subcategory: row.subcategory === from ? to : row.subcategory,
        lineItems: JSON.stringify(items.map((item) =>
          item.subcategory === from ? { ...item, subcategory: to } : item
        )),
        updatedAt: new Date(),
      }).where(eq(transactions.id, row.id)).run();
      migrated++;
    }
    db.update(classificationRules).set({ subcategory: to }).where(and(
      eq(classificationRules.category, category), eq(classificationRules.subcategory, from),
    )).run();
    return { ...ok, migrated };
  });
}

const subcategoryChangeArg = z.object({ category: categoryArg, from: categoryArg, to: nameArg });

export function renameSubcategory(ledger: LedgerDb, input: z.input<typeof subcategoryChangeArg>) {
  const { category, from, to } = subcategoryChangeArg.parse(input);
  return changeSubcategory(ledger, category, from, to, "rename");
}

export function mergeSubcategories(ledger: LedgerDb, input: z.input<typeof subcategoryChangeArg>) {
  const { category, from, to } = subcategoryChangeArg.parse(input);
  return changeSubcategory(ledger, category, from, to, "merge");
}

export function deleteSubcategory(ledger: LedgerDb, input: { category: string; name: string }) {
  const { category, name } = subcategoryArg.parse(input);
  return changeSubcategory(ledger, category, name, "", "delete");
}
