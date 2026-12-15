// Drizzle schema for the household ledger.
//
// Money is stored as integer cents (amount_cents) — never floats. Every
// aggregate filters on `type` ('expense' | 'income' | 'transfer') and only
// counts status='confirmed' rows; pending rows are the review inbox. A
// refund is a negative expense in the original category/subcategory, so it
// nets against the purchase and never counts as income; income and
// transfer amounts stay positive. Transfers move money between accounts
// and are excluded from income/expense totals by construction.

import { index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const accounts = sqliteTable("accounts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  kind: text("kind", {
    enum: ["cash", "investment", "credit_card", "liability"],
  }).notNull(),
  openingBalanceCents: integer("opening_balance_cents").notNull().default(0),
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
  accountId: integer("account_id").references(() => accounts.id, { onDelete: "set null" }),
  toAccountId: integer("to_account_id").references(() => accounts.id, { onDelete: "set null" }),
  /** Local calendar day, YYYY-MM-DD. */
  date: text("date").notNull(),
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
  fingerprint: text("fingerprint").notNull().default(""),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  originRef: text("origin_ref"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
}, (table) => [index("idx_transactions_fingerprint").on(table.fingerprint)]);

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
 * the 15 base categories and their subcategories are seeded from core on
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

export const chatMessages = sqliteTable("chat_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  role: text("role", { enum: ["user", "assistant", "tool"] }).notNull(),
  contentJson: text("content_json").notNull(),
  toolCallId: text("tool_call_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const chatSummary = sqliteTable("chat_summary", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  uptoMessageId: integer("upto_message_id")
    .references(() => chatMessages.id, { onDelete: "set null" }),
  summaryText: text("summary_text").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const attachments = sqliteTable("attachments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  localUri: text("local_uri").notNull(),
  sha256: text("sha256").notNull().unique(),
  ocrText: text("ocr_text").notNull().default(""),
  ocrConfidence: real("ocr_confidence"),
  status: text("status", { enum: ["queued", "read", "sent", "done"] })
    .notNull()
    .default("queued"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const pendingActions = sqliteTable("pending_actions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  toolName: text("tool_name").notNull(),
  argsJson: text("args_json").notNull(),
  previewJson: text("preview_json").notNull(),
  status: text("status", { enum: ["waiting", "approved", "declined", "expired"] })
    .notNull()
    .default("waiting"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const statementImports = sqliteTable("statement_imports", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  accountId: integer("account_id").references(() => accounts.id, { onDelete: "set null" }),
  period: text("period").notNull(),
  fileName: text("file_name").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const statementLines = sqliteTable("statement_lines", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  importId: integer("import_id").notNull()
    .references(() => statementImports.id, { onDelete: "cascade" }),
  date: text("date").notNull(),
  amountCents: integer("amount_cents").notNull(),
  description: text("description").notNull(),
  matchTxId: integer("match_tx_id").references(() => transactions.id, { onDelete: "set null" }),
  matchStatus: text("match_status").notNull().default("unmatched"),
});

export const outbox = sqliteTable("outbox", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind").notNull(),
  payloadJson: text("payload_json").notNull(),
  status: text("status").notNull().default("queued"),
  tries: integer("tries").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const schemaMigrations = sqliteTable("schema_migrations", {
  version: integer("version").primaryKey(),
  name: text("name").notNull(),
  appliedAt: integer("applied_at", { mode: "timestamp_ms" }).notNull(),
});

export function computeTransactionFingerprint(input: {
  date: string;
  amountCents: number;
  merchant: string;
}): string {
  const merchant = input.merchant.trim().toLowerCase().replace(/\s+/g, " ");
  return JSON.stringify([input.date.trim(), input.amountCents, merchant]);
}
