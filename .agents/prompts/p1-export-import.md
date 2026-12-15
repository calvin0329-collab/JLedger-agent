You are codex:sol (gpt-6.2-sol, medium). Implement task `p1-export-import` (L3) for JLedger iOS P1.

## Owned files (ONLY create/edit these)
- `apps/mobile/src/data/export.ts`
- `apps/mobile/src/data/index.ts` (add `export * from "./export";` only)
- `apps/mobile/tests/export-import.test.ts`

Do NOT touch `.agents/`, `packages/core/`, `apps/mobile/app/`, `apps/mobile/package.json`, `schema.ts`, `migrations.ts`, `repo.ts`, or any protected Muse files.

## Environment & pitfalls
- `apps/mobile` uses `drizzle-orm@^0.45.4`, `zod@^4.6.7`, `typescript@~6.0.3`, Bun `1.3.11`.
- CRITICAL: Do NOT import `expo-sqlite`, `expo-db.ts`, or `react-native` anywhere in `export.ts` or tests.
- CRITICAL: `apps/mobile/tests/navigation.test.ts` forbids `fetch(`, `XMLHttpRequest`, and any URL matching `http(s)://` anywhere in `apps/mobile/src/` (even in comments).

## Requirements (incorporating `p1-plan-challenge` #4 & #5)

### 1. Versioned Full-Ledger JSON Export (`exportLedgerJson`, `serializeLedgerJson`)
- Export `LEDGER_EXPORT_SCHEMA_VERSION = 1` and `LedgerExportV1` type.
- `exportLedgerJson(ledger: LedgerDb, options?: { exportedAt?: Date }): LedgerExportV1`:
  - `schemaVersion: 1`
  - `exportedAt`: ISO-8601 string (`(options?.exportedAt ?? new Date()).toISOString()`)
  - `attachmentMode: "metadata_only"` (P1 exports attachment metadata only, never binary file bytes)
  - `sequences: Record<string, number>`: read `sqlite_sequence` (`SELECT name, seq FROM sqlite_sequence`) for autoincrement ledger tables so deleted high IDs preserve `AUTOINCREMENT` across round-trip.
  - `tables`: ALL 16 ledger tables (`accounts`, `transactions`, `budgets`, `net_worth_snapshots`, `settings`, `categories`, `subcategories`, `classification_rules`, `category_proposals`, `chat_messages`, `chat_summary`, `attachments`, `pending_actions`, `statement_imports`, `statement_lines`, `outbox`), each ordered deterministically by primary key (`id` ASC, `month` ASC, `key` ASC), storing exact integer timestamps (ms) and exact integer cents.
- `serializeLedgerJson(ledger: LedgerDb, options?: { exportedAt?: Date; pretty?: boolean }): string`.

### 2. Atomic Replace JSON Import (`validateLedgerExport`, `importLedgerJson`)
- Explicit **replace** semantics (documented in exported type/function JSDoc): replaces all 16 ledger tables inside a single atomic `ledger.raw.transaction(...)`.
- `validateLedgerExport(rawInput: string | unknown): LedgerExportV1` runs BEFORE touching the DB:
  - Parses JSON if `rawInput` is a string (clear error on invalid JSON).
  - Enforces `schemaVersion === 1` (reject missing, non-integer, `0`, `2`, strings, etc.).
  - Enforces `attachmentMode === "metadata_only"`.
  - Strict Zod validation of EVERY row across all 16 tables:
    - Integer cents within `[-100_000_000_00, 100_000_000_00]` (reject floats, `NaN`, `Infinity`, strings, out-of-range).
    - `transactions.amountCents !== 0`; valid enums (`TX_TYPES`, `ACCOUNT_KINDS`, statuses, roles, kinds); valid real `YYYY-MM-DD` dates (`!startsWith("0000-")`); valid `HH:MM` or `null` time; valid `lineItems` JSON string (must parse to an array of valid line items with integer cents; for confirmed/pending rows with lineItems, validate item schema cleanly).
    - Reject duplicate primary keys (`id` / `month` / `key`) and duplicate unique keys (`budgets.category`, `categories.name`, `attachments.sha256`).
    - Validate `sequences` values are non-negative safe integers for known autoincrement table names.
  - Referential integrity check BEFORE any DB writes:
    - `transactions.accountId` / `toAccountId` (if non-null) must exist in `tables.accounts` IDs.
    - `statement_imports.accountId` (if non-null) must exist in `tables.accounts` IDs.
    - `statement_lines.importId` must exist in `tables.statement_imports` IDs.
    - `statement_lines.matchTxId` (if non-null) must exist in `tables.transactions` IDs.
    - `chat_summary.uptoMessageId` (if non-null) must exist in `tables.chat_messages` IDs.
    - `category_proposals.txId` (if non-null) must exist in `tables.transactions` IDs.
- `importLedgerJson(ledger: LedgerDb, rawInput: string | unknown): { ok: true; counts: Record<string, number> }`:
  - Calls `validateLedgerExport(rawInput)` first.
  - Inside `ledger.raw.transaction(...)`:
    1. Verify `PRAGMA foreign_keys` is `1` (throw if not).
    2. Delete all 16 tables in reverse FK dependency order (never touch `schema_migrations`).
    3. Insert all 16 tables in FK dependency order preserving exact primary key IDs, timestamps, defaults, and nullable values.
    4. Restore `sqlite_sequence` for every autoincrement table to `Math.max(parsed.sequences[table] ?? 0, maxRowId)` (updating or inserting into `sqlite_sequence` when > 0, deleting entry when 0) so deleted high IDs preserve `AUTOINCREMENT` on subsequent inserts!
    5. Run `PRAGMA foreign_key_check`; if any row is returned, throw so the transaction rolls back completely.
  - If ANY error occurs at any step, SQLite rolls back atomically leaving pre-existing ledger data 100% intact.

### 3. RFC-4180 CSV Export (`exportTransactionsCsv`)
- `exportTransactionsCsv(ledger: LedgerDb, options?: { month?: string; includePending?: boolean; includeBom?: boolean }): string`:
  - Default `includePending = true`, `includeBom = true` (UTF-8 BOM `\uFEFF` prefix).
  - Strict RFC-4180 escaping (`\r\n` CRLF lines, quote fields containing `,`, `"`, `\r`, `\n`, double `"` -> `""`).
  - Formula-injection protection on free-text columns (`merchant`, `note`, `category`, `category_display`, `subcategory`, `account`, `to_account`): if trimmed/raw value starts with `=`, `+`, `-`, `@`, `\t`, or `\r`, prefix with `'` before RFC-4180 quoting. Do NOT alter numeric columns (`amount_cad`, `amount_cents`, `id`, `line_items_count`) so negative refunds stay exact (`-23.45`, `-2345`).
  - Columns: `id,date,time,status,type,amount_cad,amount_cents,category,category_display,subcategory,merchant,note,account,to_account,source,line_items_count`.
  - Ordered `date DESC, time DESC, id DESC`. Optional `month` filter (`YYYY-MM`) validated with Zod.

### 4. Tests (`apps/mobile/tests/export-import.test.ts`)
Use `openBunLedgerDb(":memory:")` + `runMigrations` + `ensureTaxonomySeeded`:
- Full 16-table round-trip (every single one of the 16 tables populated with realistic synthetic data, including line items, negative refunds, transfers, pending rows, renamed categories, `attachments` metadata-only). Delete high IDs (e.g., create accounts/transactions up to high IDs and delete the highest ones), export JSON, import into a fresh DB AND import over a different non-empty DB -> verify **row-for-row deep equality** across all 16 tables (via re-export comparison & direct table queries) AND verify subsequent `addAccount` / `addTransaction` receive IDs strictly greater than the deleted high IDs (`AUTOINCREMENT` preserved!).
- Rejection + full-rollback tests (seed existing DB, verify rejected import throws AND existing DB snapshot is 100% unchanged):
  - Invalid JSON string, missing/unsupported `schemaVersion` (`0`, `2`, `"1"`), wrong `attachmentMode`
  - Malformed rows: float cents `12.34`, out-of-range cents `100_000_000_01`, zero amount `0`, invalid date `2026-02-30`, invalid `lineItems` JSON
  - Duplicate IDs (`accounts`, `transactions`) and duplicate unique keys (`budgets.category`, `categories.name`, `attachments.sha256`)
  - Orphan references for EVERY FK (`transactions.accountId`, `transactions.toAccountId`, `statement_imports.accountId`, `statement_lines.importId`, `statement_lines.matchTxId`, `chat_summary.uptoMessageId`, `category_proposals.txId`)
  - Mid-transaction failure (e.g., temporary trigger raising `ABORT` during import) rolls back atomically and preserves 100% of existing rows!
- CSV tests: UTF-8 BOM on/off, RFC-4180 commas/quotes/newlines/Chinese characters, negative refund `amount_cad` (`-23.45`) and `amount_cents` (`-2345`) untouched, formula-injection strings (`=CMD()`, `+123`, `-1+1`, `@SUM`) neutralized safely in text fields, `month` and `includePending: false` filters.
- Confirm in your summary how you verified the tests catch regressions (negative control).

## Verification (run in `apps/mobile`)
- `bun run typecheck` (exit 0)
- `bun test ./tests` (all tests pass, 0 fail)
Report changed files, exact test/assertion counts, and negative-control verification.
