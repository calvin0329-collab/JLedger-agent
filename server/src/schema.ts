// Drizzle schema for the household ledger.
//
// Money is stored as integer cents (amount_cents) — never floats. Every
// aggregate filters on `type` ('expense' | 'income' | 'transfer') and only
// counts status='confirmed' rows; pending rows are the review inbox. A
// refund is a negative expense in the original category/subcategory, so it
// nets against the purchase and never counts as income; income and
// transfer amounts stay positive. Transfers move money between accounts
// and are excluded from income/expense totals by construction.

import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const accounts = sqliteTable("accounts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  kind: text("kind", {
    enum: ["cash", "investment", "credit_card", "liability"],
  }).notNull(),
  openingBalanceCents: integer("opening_balance_cents").notNull().default(0),
  /** Day the opening balance is as of (YYYY-MM-DD). Only confirmed
   * transactions effective after this day move the balance, so a
   * charge account can start tracking mid-history without double
   * counting what the opening balance already includes. Null (every
   * account created before this column existed) keeps the original
   * behaviour: all confirmed transactions count. */
  openingDate: text("opening_date"),
  archived: integer("archived").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const transactions = sqliteTable("transactions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  type: text("type", { enum: ["expense", "income", "transfer"] }).notNull(),
  amountCents: integer("amount_cents").notNull(),
  category: text("category").notNull(),
  subcategory: text("subcategory").notNull().default(""),
  /** JSON array of line items: [{name, subcategory, quantity?, unitPriceCents?, amountCents}] */
  lineItems: text("line_items").notNull().default("[]"),
  merchant: text("merchant").notNull().default(""),
  note: text("note").notNull().default(""),
  accountId: integer("account_id"),
  toAccountId: integer("to_account_id"),
  /** Local calendar day, YYYY-MM-DD. Statistics group by this day. */
  date: text("date").notNull(),
  /** Day the charge/payment actually posted to its account, when that
   * differs from `date` (late posting). Account balances and amounts
   * due use postedDate ?? date; statistics never do. */
  postedDate: text("posted_date"),
  /** Optional local time, HH:MM. */
  time: text("time"),
  status: text("status", { enum: ["pending", "confirmed"] })
    .notNull()
    .default("confirmed"),
  source: text("source").notNull().default("manual"),
  /** Smart-classification metadata recorded when the row entered the
   * inbox: confidence ('high' | 'medium' | 'low' | '') and the human
   * readable basis shown on the inbox card. */
  suggestionConfidence: text("suggestion_confidence").notNull().default(""),
  suggestionNote: text("suggestion_note").notNull().default(""),
  /** A not-yet-created category/subcategory proposed together with this
   * transaction. Approving the transaction creates them; changing the
   * category or rejecting the transaction drops the proposal. */
  proposedCategory: text("proposed_category"),
  proposedSubcategory: text("proposed_subcategory"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** One issued statement for a charge/credit account. The amount due
 * is computed live from the latest statement: its balance (or the
 * minimum due, when set) minus confirmed payments posted after the
 * statement date, plus payments that bounced back. A newer statement
 * already includes any unpaid remainder, so only the latest counts. */
export const statements = sqliteTable("statements", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id").notNull(),
  /** Closing day, YYYY-MM-DD. */
  statementDate: text("statement_date").notNull(),
  /** Payment deadline, YYYY-MM-DD. */
  dueDate: text("due_date").notNull(),
  balanceCents: integer("balance_cents").notNull(),
  /** Null means the full statement balance is due. */
  minimumDueCents: integer("minimum_due_cents"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const budgets = sqliteTable("budgets", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  category: text("category").notNull().unique(),
  limitCents: integer("limit_cents").notNull(),
});

/** One real net-worth reading per month, recorded when the user opens the
 * net-worth view. History is never backfilled or fabricated. */
export const netWorthSnapshots = sqliteTable("net_worth_snapshots", {
  month: text("month").primaryKey(),
  netWorthCents: integer("net_worth_cents").notNull(),
  recordedAt: integer("recorded_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/** The category taxonomy, moved out of code into data so it can grow:
 * the 14 base categories/subcategories are seeded from constants.ts on
 * first use (is_system=1, undeletable); user-approved categories are
 * added by createCategory / proposal approval. `name` is the canonical
 * key stored on transactions; `displayName` is what the UI shows and is
 * freely renamable without touching history. */
export const categories = sqliteTable("categories", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  displayName: text("display_name").notNull(),
  icon: text("icon").notNull().default("tag"),
  color: text("color").notNull().default("#8E8E93"),
  sort: integer("sort").notNull().default(0),
  type: text("type", { enum: ["expense", "income", "transfer"] }).notNull(),
  isSystem: integer("is_system").notNull().default(0),
  archived: integer("archived").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const subcategories = sqliteTable("subcategories", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  /** Canonical category name this subcategory belongs to. */
  category: text("category").notNull(),
  name: text("name").notNull(),
  sort: integer("sort").notNull().default(0),
  isSystem: integer("is_system").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** "My classification rules" — learned from the user's own corrections,
 * approvals, renames and merges. Priority when suggesting:
 * the user's in-the-moment choice > these rules > generic keyword rules.
 * kind: 'merchant' (pattern = normalized merchant), 'keyword' (pattern =
 * a phrase matched against merchant+note), 'item' (pattern = normalized
 * line-item name). */
export const classificationRules = sqliteTable("classification_rules", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind", { enum: ["merchant", "keyword", "item"] }).notNull(),
  pattern: text("pattern").notNull(),
  category: text("category").notNull(),
  subcategory: text("subcategory").notNull().default(""),
  /** 'correction' (user changed a classification) outranks 'approval'. */
  source: text("source").notNull().default("correction"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

/** Category housekeeping that waits for the user's approval: creating a
 * new category/subcategory, merging subcategories, or reclassifying a
 * historical transaction. Nothing here ever applies itself.
 * Field usage by kind:
 *  - new_category: proposedName = the new category's name;
 *    proposedSubcategory = default subcategory for the linked tx.
 *  - new_subcategory: category = parent category, proposedName = the
 *    new subcategory's name.
 *  - merge: category = parent category, proposedName = source
 *    subcategory, proposedCategory = target subcategory.
 *  - reclassify: txId = the transaction, proposedCategory /
 *    proposedSubcategory = where it should move. */
export const categoryProposals = sqliteTable("category_proposals", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind", {
    enum: ["new_category", "new_subcategory", "merge", "reclassify"],
  }).notNull(),
  category: text("category").notNull().default(""),
  proposedName: text("proposed_name").notNull().default(""),
  proposedCategory: text("proposed_category").notNull().default(""),
  proposedSubcategory: text("proposed_subcategory").notNull().default(""),
  proposedIcon: text("proposed_icon").notNull().default("tag"),
  proposedColor: text("proposed_color").notNull().default("#8E8E93"),
  txId: integer("tx_id"),
  reason: text("reason").notNull().default(""),
  status: text("status", { enum: ["pending", "approved", "rejected"] })
    .notNull()
    .default("pending"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
