import { getTableColumns } from "drizzle-orm";
import { z } from "zod";
import { ACCOUNT_KINDS, TX_TYPES } from "../../../../packages/core/src/index";
import type { LedgerDb } from "./db";
import * as schema from "./schema";

export const LEDGER_EXPORT_SCHEMA_VERSION = 1;

const text = z.string();
const integer = z.number().int();
const flag = z.union([z.literal(0), z.literal(1)]);
const cents = integer.min(-100_000_000_00).max(100_000_000_00);
const date = z.iso.date().refine((value) => !value.startsWith("0000-"));
const month = text.length(7).regex(/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/);
const txType = z.enum(TX_TYPES);

const lineItemList = z.array(z.strictObject({
  name: text.min(1).max(120),
  subcategory: text.max(40).optional(),
  quantity: z.number().positive().max(100_000).optional(),
  unitPriceCents: cents.nonnegative().optional(),
  amountCents: cents,
}));

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

// Insertion order follows dependencies. The same list is traversed in reverse for deletion.
const tableSchemas = {
  accounts: z.array(z.strictObject({
    id: integer, name: text, kind: z.enum(ACCOUNT_KINDS),
    openingBalanceCents: cents, archived: flag, createdAt: integer,
  })),
  transactions: z.array(z.strictObject({
    id: integer, type: txType, amountCents: cents.refine((value) => value !== 0, "Amount must not be zero"),
    category: text, subcategory: text, lineItems: text,
    merchant: text, note: text, accountId: integer.nullable(), toAccountId: integer.nullable(),
    date, time: z.iso.time({ precision: -1 }).nullable(), status: z.enum(["pending", "confirmed"]),
    source: text, suggestionConfidence: z.enum(["", "high", "medium", "low"]), suggestionNote: text,
    proposedCategory: text.nullable(), proposedSubcategory: text.nullable(),
    fingerprint: text, updatedAt: integer, originRef: text.nullable(), createdAt: integer,
  }).superRefine((row, ctx) => {
    const items = lineItemList.safeParse(parseJson(row.lineItems));
    if (!items.success) {
      for (const issue of items.error.issues) {
        ctx.addIssue({ ...issue, path: ["lineItems", ...issue.path] });
      }
      return;
    }
    if (row.status === "confirmed" && items.data.length &&
        items.data.reduce((sum, item) => sum + item.amountCents, 0) !== row.amountCents) {
      ctx.addIssue({ code: "custom", path: ["lineItems"], message: "Line items must add up to the transaction amount" });
    }
  })),
  budgets: z.array(z.strictObject({ id: integer, category: text, limitCents: cents })),
  net_worth_snapshots: z.array(z.strictObject({ month, netWorthCents: cents, recordedAt: integer })),
  settings: z.array(z.strictObject({ key: text, value: text })),
  categories: z.array(z.strictObject({
    id: integer, name: text, displayName: text, icon: text, color: text, sort: integer,
    type: txType, isSystem: flag, archived: flag, createdAt: integer,
  })),
  subcategories: z.array(z.strictObject({
    id: integer, category: text, name: text, sort: integer, isSystem: flag, createdAt: integer,
  })),
  classification_rules: z.array(z.strictObject({
    id: integer, kind: z.enum(["merchant", "keyword", "item"]), pattern: text,
    category: text, subcategory: text, source: text, createdAt: integer,
  })),
  category_proposals: z.array(z.strictObject({
    id: integer, kind: z.enum(["new_category", "new_subcategory", "merge", "reclassify"]),
    category: text, proposedName: text, proposedCategory: text, proposedSubcategory: text,
    proposedIcon: text, proposedColor: text, txId: integer.nullable(), reason: text,
    status: z.enum(["pending", "approved", "rejected"]), createdAt: integer,
  })),
  chat_messages: z.array(z.strictObject({
    id: integer, role: z.enum(["user", "assistant", "tool"]), contentJson: text,
    toolCallId: text.nullable(), createdAt: integer,
  })),
  chat_summary: z.array(z.strictObject({
    id: integer, uptoMessageId: integer.nullable(), summaryText: text, updatedAt: integer,
  })),
  attachments: z.array(z.strictObject({
    id: integer, localUri: text, sha256: text, ocrText: text, ocrConfidence: z.number().nullable(),
    status: z.enum(["queued", "read", "sent", "done"]), createdAt: integer,
  })),
  pending_actions: z.array(z.strictObject({
    id: integer, toolName: text, argsJson: text, previewJson: text,
    status: z.enum(["waiting", "approved", "declined", "expired"]), createdAt: integer,
  })),
  statement_imports: z.array(z.strictObject({
    id: integer, accountId: integer.nullable(), period: text, fileName: text, createdAt: integer,
  })),
  statement_lines: z.array(z.strictObject({
    id: integer, importId: integer, date, amountCents: cents, description: text,
    matchTxId: integer.nullable(), matchStatus: text,
  })),
  outbox: z.array(z.strictObject({
    id: integer, kind: text, payloadJson: text, status: text, tries: integer.nonnegative(), createdAt: integer,
  })),
};
type TableName = keyof typeof tableSchemas;

const drizzleTables = {
  accounts: schema.accounts,
  transactions: schema.transactions,
  budgets: schema.budgets,
  net_worth_snapshots: schema.netWorthSnapshots,
  settings: schema.settings,
  categories: schema.categories,
  subcategories: schema.subcategories,
  classification_rules: schema.classificationRules,
  category_proposals: schema.categoryProposals,
  chat_messages: schema.chatMessages,
  chat_summary: schema.chatSummary,
  attachments: schema.attachments,
  pending_actions: schema.pendingActions,
  statement_imports: schema.statementImports,
  statement_lines: schema.statementLines,
  outbox: schema.outbox,
} satisfies Record<TableName, unknown>;

const tableNames = Object.keys(tableSchemas) as TableName[];
const sequenceNames = tableNames.filter((name) => name !== "settings" && name !== "net_worth_snapshots");
const sequenceNameSchema = z.enum(sequenceNames);

function primaryKey(table: TableName) {
  if (table === "settings") return "key";
  if (table === "net_worth_snapshots") return "month";
  return "id";
}

function columns(table: TableName) {
  const dbColumns: Record<string, { name: string }> = getTableColumns(drizzleTables[table]);
  return Object.keys(tableSchemas[table].element.shape).map((key) => {
    const column = dbColumns[key];
    if (!column) throw new Error(`Missing ledger column ${table}.${key}`);
    return { key, name: column.name };
  });
}

const exportSchema = z.strictObject({
  schemaVersion: z.literal(LEDGER_EXPORT_SCHEMA_VERSION),
  exportedAt: z.iso.datetime({ offset: true }),
  attachmentMode: z.literal("metadata_only"),
  sequences: z.partialRecord(sequenceNameSchema, integer.nonnegative()),
  tables: z.strictObject(tableSchemas),
});

/** Versioned backup of all ledger rows. Import replaces the ledger. Attachments contain metadata only. */
export type LedgerExportV1 = Omit<z.infer<typeof exportSchema>, "sequences"> & {
  sequences: Record<string, number>;
};

export function exportLedgerJson({ raw }: LedgerDb, options?: { exportedAt?: Date }): LedgerExportV1 {
  const exportedAt = (options?.exportedAt ?? new Date()).toISOString();
  return raw.transaction(() => {
    const tables = Object.fromEntries(tableNames.map((table) => {
      const fields = columns(table).map(({ key, name }) => `"${name}" AS "${key}"`);
      return [table, raw.getAll(`SELECT ${fields.join(", ")} FROM "${table}" ORDER BY "${primaryKey(table)}" ASC`)];
    })) as LedgerExportV1["tables"];

    const sequences = Object.fromEntries(raw.getAll<{ name: string; seq: number }>(
      "SELECT name, seq FROM sqlite_sequence ORDER BY name",
    ).filter(({ name }) => sequenceNameSchema.safeParse(name).success).map(({ name, seq }) => [name, seq]));

    return { schemaVersion: LEDGER_EXPORT_SCHEMA_VERSION, exportedAt, attachmentMode: "metadata_only", sequences, tables };
  });
}

export function serializeLedgerJson(ledger: LedgerDb, options?: { exportedAt?: Date; pretty?: boolean }): string {
  return JSON.stringify(exportLedgerJson(ledger, options), null, options?.pretty ? 2 : undefined);
}

function uniqueValues<T, K extends keyof T>(rows: readonly T[], key: K, table: TableName) {
  const values = new Set<T[K]>();
  for (const row of rows) {
    const value = row[key];
    if (values.has(value)) throw new Error(`Duplicate ${table}.${String(key)}: ${String(value)}`);
    values.add(value);
  }
  return values;
}

function checkReferences<K extends string>(
  table: TableName, rows: readonly Record<K, number | null>[], column: K, ids: ReadonlySet<number>,
) {
  for (const row of rows) {
    const id = row[column];
    if (id !== null && !ids.has(id)) throw new Error(`Orphan reference ${table}.${column}: ${id}`);
  }
}

export function validateLedgerExport(rawInput: unknown): LedgerExportV1 {
  const input = typeof rawInput === "string" ? parseJson(rawInput) : rawInput;
  if (typeof rawInput === "string" && input === undefined) throw new Error("Invalid ledger JSON");

  const parsed = exportSchema.parse(input);
  const { tables } = parsed;
  const ids = new Map(sequenceNames.map((name) => [
    name, uniqueValues<{ id: number }, "id">(tables[name], "id", name),
  ]));
  uniqueValues(tables.net_worth_snapshots, "month", "net_worth_snapshots");
  uniqueValues(tables.settings, "key", "settings");
  uniqueValues(tables.budgets, "category", "budgets");
  uniqueValues(tables.categories, "name", "categories");
  uniqueValues(tables.attachments, "sha256", "attachments");

  checkReferences("transactions", tables.transactions, "accountId", ids.get("accounts")!);
  checkReferences("transactions", tables.transactions, "toAccountId", ids.get("accounts")!);
  checkReferences("statement_imports", tables.statement_imports, "accountId", ids.get("accounts")!);
  checkReferences("statement_lines", tables.statement_lines, "importId", ids.get("statement_imports")!);
  checkReferences("statement_lines", tables.statement_lines, "matchTxId", ids.get("transactions")!);
  checkReferences("chat_summary", tables.chat_summary, "uptoMessageId", ids.get("chat_messages")!);
  checkReferences("category_proposals", tables.category_proposals, "txId", ids.get("transactions")!);
  return parsed;
}

/** Atomically replaces all ledger tables with the validated backup. Migration history stays in place. */
export function importLedgerJson(ledger: LedgerDb, rawInput: unknown): { ok: true; counts: Record<string, number> } {
  const { tables, sequences } = validateLedgerExport(rawInput);
  const { raw } = ledger;

  return raw.transaction(() => {
    if (raw.getFirst<{ foreign_keys: number }>("PRAGMA foreign_keys")?.foreign_keys !== 1) {
      throw new Error("SQLite foreign key enforcement is disabled");
    }

    for (const table of [...tableNames].reverse()) raw.run(`DELETE FROM "${table}"`);
    const counts: Record<string, number> = {};
    for (const table of tableNames) {
      const fields = columns(table);
      const names = fields.map(({ name }) => `"${name}"`).join(", ");
      const placeholders = fields.map(() => "?").join(", ");
      const sql = `INSERT INTO "${table}" (${names}) VALUES (${placeholders})`;
      const rows: ReadonlyArray<Record<string, string | number | null>> = tables[table];
      for (const row of rows) raw.run(sql, fields.map(({ key }) => row[key]!));
      counts[table] = rows.length;
    }

    for (const table of sequenceNames) {
      const sequence = tables[table].reduce((max, { id }) => Math.max(max, id), sequences[table] ?? 0);
      raw.run("DELETE FROM sqlite_sequence WHERE name = ?", [table]);
      if (sequence > 0) raw.run("INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)", [table, sequence]);
    }

    if (raw.getFirst("PRAGMA foreign_key_check")) throw new Error("SQLite foreign key check failed");
    return { ok: true, counts };
  });
}

const csvHeader = [
  "id", "date", "time", "status", "type", "amount_cad", "amount_cents", "category",
  "category_display", "subcategory", "merchant", "note", "account", "to_account", "source", "line_items_count",
].join(",");

function escapeCsv(value: string | number | null): string {
  const cell = String(value ?? "");
  return /[",\r\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell;
}

function csvText(value: string | null): string {
  return value && /^[^\S\t\r]*[=+@\-\t\r]/.test(value) ? `'${value}` : value ?? "";
}

type CsvRow = Pick<LedgerExportV1["tables"]["transactions"][number],
  "id" | "date" | "time" | "status" | "type" | "amountCents" | "category" |
  "subcategory" | "merchant" | "note" | "source" | "lineItems"
> & { categoryDisplay: string; account: string | null; toAccount: string | null };

export function exportTransactionsCsv(
  { raw }: LedgerDb,
  options?: { month?: string; includePending?: boolean; includeBom?: boolean },
): string {
  const conditions: string[] = [];
  const params: string[] = [];
  if (options?.month !== undefined) {
    const selectedMonth = month.parse(options.month);
    conditions.push("tx.date BETWEEN ? AND ?");
    params.push(`${selectedMonth}-01`, `${selectedMonth}-31`);
  }
  if (options?.includePending === false) conditions.push("tx.status = 'confirmed'");
  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const rows = raw.getAll<CsvRow>(`
    SELECT tx.id, tx.date, tx.time, tx.status, tx.type, tx.amount_cents AS amountCents,
      tx.category, COALESCE(category.display_name, tx.category) AS categoryDisplay,
      tx.subcategory, tx.merchant, tx.note, account.name AS account, destination.name AS toAccount,
      tx.source, tx.line_items AS lineItems
    FROM transactions AS tx
    LEFT JOIN categories AS category ON tx.category = category.name
    LEFT JOIN accounts AS account ON tx.account_id = account.id
    LEFT JOIN accounts AS destination ON tx.to_account_id = destination.id
    ${where}
    ORDER BY tx.date DESC, tx.time DESC, tx.id DESC
  `, params);

  const lines = rows.map((row) => {
    const lineItems = parseJson(row.lineItems);
    return [
      row.id, row.date, row.time, row.status, row.type, (row.amountCents / 100).toFixed(2), row.amountCents,
      csvText(row.category), csvText(row.categoryDisplay), csvText(row.subcategory), csvText(row.merchant),
      csvText(row.note), csvText(row.account), csvText(row.toAccount), csvText(row.source),
      Array.isArray(lineItems) ? lineItems.length : 0,
    ].map(escapeCsv).join(",");
  });
  const bom = options?.includeBom === false ? "" : "\uFEFF";
  return `${bom}${[csvHeader, ...lines].join("\r\n")}\r\n`;
}
