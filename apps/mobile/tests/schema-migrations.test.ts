import { expect, test } from "bun:test";
import { getTableConfig, SQLiteTable } from "drizzle-orm/sqlite-core";
import { SUBCATEGORIES } from "../../../packages/core/src/index";
import { openBunLedgerDb } from "../src/data/bun-db";
import {
  addTransaction, ensureTaxonomySeeded, listCategories, MIGRATIONS, renameCategory,
  runMigrations, runSqliteDriverSmokeTest,
} from "../src/data";
import * as schema from "../src/data/schema";

test("migrates all tables with the declared column definitions, indexes and foreign keys", () => {
  const ledger = openBunLedgerDb(":memory:");
  runMigrations(ledger);

  const tables = ledger.raw.getAll<{ name: string; sql: string }>(
    "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name <> 'sqlite_sequence' ORDER BY name",
  );
  expect(tables.map(({ name }) => name)).toEqual([
    "accounts", "attachments", "budgets", "categories", "category_proposals", "chat_messages",
    "chat_summary", "classification_rules", "net_worth_snapshots", "outbox", "pending_actions",
    "schema_migrations", "settings", "statement_imports", "statement_lines", "subcategories",
    "transactions",
  ]);
  expect(ledger.raw.getFirst("PRAGMA foreign_keys")).toEqual({ foreign_keys: 1 });
  expect(() => ledger.raw.run(
    "INSERT INTO statement_lines (import_id, date, amount_cents, description) VALUES (?, ?, ?, ?)",
    [1, "2400-01-01", 100, "未关联"],
  )).toThrow(/foreign key/i);
  expect(() => runSqliteDriverSmokeTest(ledger)).not.toThrow();
  expect(() => runSqliteDriverSmokeTest(ledger)).not.toThrow();
  expect(ledger.raw.getFirst("SELECT version, name FROM schema_migrations"))
    .toEqual({ version: 1, name: MIGRATIONS[0]!.name });

  for (const table of Object.values(schema)) {
    if (!(table instanceof SQLiteTable)) continue;
    const config = getTableConfig(table);
    expect(ledger.raw.getAll("SELECT name, type, [notnull], dflt_value, pk FROM pragma_table_info(?)", [config.name]))
      .toEqual(config.columns.map((column) => ({
        name: column.name,
        type: column.getSQLType().toUpperCase(),
        notnull: Number(column.notNull),
        dflt_value: typeof column.default === "string"
          ? `'${column.default.replace(/'/g, "''")}'`
          : column.default === undefined ? null : String(column.default),
        pk: Number(column.primary),
      })));
    if (config.columns.some((column) => column.name === "id" && column.primary)) {
      expect(tables.find((row) => row.name === config.name)?.sql)
        .toContain("INTEGER PRIMARY KEY AUTOINCREMENT");
    }
    const links = ledger.raw.getAll<{ from: string; table: string; to: string; on_delete: string }>(
      "SELECT [from], [table], [to], on_delete FROM pragma_foreign_key_list(?) ORDER BY [from]",
      [config.name],
    );
    expect(links).toEqual(config.foreignKeys.map((key) => {
      const ref = key.reference();
      return {
        from: ref.columns[0]!.name,
        table: getTableConfig(ref.foreignTable).name,
        to: ref.foreignColumns[0]!.name,
        on_delete: key.onDelete?.toUpperCase() ?? "NO ACTION",
      };
    }).sort((a, b) => a.from.localeCompare(b.from)));

    const indexColumns = ledger.raw.getAll<{ name: string; unique: number; origin: string; column: string }>(
      `SELECT i.name, i.[unique], i.origin, c.name AS [column]
       FROM pragma_index_list(?) i JOIN pragma_index_info(i.name) c WHERE i.origin <> 'pk'
       ORDER BY c.name`,
      [config.name],
    );
    expect(indexColumns.map(({ name, unique, origin, column }) => ({
      name: origin === "u" ? null : name, unique, column,
    }))).toEqual([
      ...config.columns.filter((column) => column.isUnique)
        .map((column) => ({ name: null, unique: 1, column: column.name })),
      ...config.indexes.map(({ config: index }) => ({
        name: index.name,
        unique: Number(index.unique),
        column: (index.columns[0] as { name: string }).name,
      })),
    ].sort((a, b) => a.column.localeCompare(b.column)));
  }
});

test("startup is idempotent and leaves user taxonomy edits intact", () => {
  const ledger = openBunLedgerDb(":memory:");
  runMigrations(ledger);
  ensureTaxonomySeeded(ledger);
  const original = listCategories(ledger).categories;
  expect(original).toHaveLength(15);
  expect(original.every((row) => row.isSystem && /^[\p{Script=Han}]+$/u.test(row.displayName))).toBe(true);
  expect(original.map((row) => row.subcategories))
    .toEqual(original.map((row) => [...(SUBCATEGORIES[row.name] ?? [])]));
  const revisions = ledger.raw.getAll("SELECT * FROM schema_migrations");
  renameCategory(ledger, { category: "Groceries", displayName: "菜篮子" });
  ledger.raw.run("DELETE FROM subcategories WHERE category = ? AND name = ?", ["Groceries", "肉类"]);

  runMigrations(ledger);
  ensureTaxonomySeeded(ledger);
  expect(ledger.raw.getAll("SELECT * FROM schema_migrations")).toEqual(revisions);
  expect(listCategories(ledger).categories).toEqual(original.map((row) =>
    row.name === "Groceries" ? {
      ...row, displayName: "菜篮子", subcategories: row.subcategories.filter((sub) => sub !== "肉类"),
    } : row
  ));
});

test("a failing migration rolls back both DDL and data and can be retried", () => {
  const ledger = openBunLedgerDb(":memory:");
  const broken = {
    version: 2,
    name: "test_atomic_migration",
    sql: [
      "CREATE TABLE retry_probe (value TEXT NOT NULL)",
      "INSERT INTO settings VALUES ('retry_probe', 'written')",
      "INSERT INTO retry_probe VALUES (NULL)",
      "INSERT INTO retry_probe VALUES ('fixed')",
    ],
  };
  expect(() => runMigrations(ledger, [...MIGRATIONS, broken])).toThrow(/NOT NULL/i);
  expect(ledger.raw.getFirst("SELECT name FROM sqlite_master WHERE name = ?", ["retry_probe"])).toBeNull();
  expect(ledger.raw.getFirst("SELECT value FROM settings WHERE key = ?", ["retry_probe"])).toBeNull();
  expect(ledger.raw.getAll("SELECT version FROM schema_migrations")).toEqual([{ version: 1 }]);

  const fixed = { ...broken, sql: broken.sql.filter((statement) => !statement.includes("(NULL)")) };
  runMigrations(ledger, [...MIGRATIONS, fixed]);
  expect(ledger.raw.getAll("SELECT version FROM schema_migrations ORDER BY version"))
    .toEqual([{ version: 1 }, { version: 2 }]);
  expect(ledger.raw.getFirst("SELECT value FROM retry_probe")).toEqual({ value: "fixed" });
});

test("equal same-day expenses remain separate and share a normalized fingerprint", () => {
  const ledger = openBunLedgerDb(":memory:");
  runMigrations(ledger);
  ensureTaxonomySeeded(ledger);
  const expense = {
    type: "expense", amountCents: 1234, category: "Dining", date: "2400-01-01",
  } as const;
  const first = addTransaction(ledger, { ...expense, merchant: "  Fake  \t Shop " });
  const second = addTransaction(ledger, { ...expense, merchant: "fake shop" });
  expect(first.id).not.toEqual(second.id);
  const rows = ledger.raw.getAll<{ fingerprint: string }>(
    "SELECT fingerprint FROM transactions ORDER BY id",
  );
  expect(rows).toHaveLength(2);
  expect(rows[0]!.fingerprint).not.toBe("");
  expect(rows[0]!.fingerprint).toBe(rows[1]!.fingerprint);
});
