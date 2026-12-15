You are codex:sol (gpt-6.2-sol, medium). Implement task `p1-schema-repo` (L3) for JLedger iOS P1.

## Owned files (ONLY create/edit these)
- `apps/mobile/src/data/schema.ts`
- `apps/mobile/src/data/db.ts`
- `apps/mobile/src/data/bun-db.ts`
- `apps/mobile/src/data/expo-db.ts`
- `apps/mobile/src/data/migrations.ts`
- `apps/mobile/src/data/repo.ts`
- `apps/mobile/src/data/index.ts`
- `apps/mobile/tests/schema-migrations.test.ts`
- `apps/mobile/tests/repo-parity.test.ts`

Do NOT touch `.agents/`, `packages/core/`, `apps/mobile/app/`, `apps/mobile/package.json`, or any protected Muse files (`package.json`, `bun.lock`, `space.json`, `drizzle/`, `server/`, `client/`, `docs/`).

## Environment & pitfalls
- `apps/mobile` has `drizzle-orm@^0.45.4`, `expo-sqlite@~58.0.19`, `zod@^4.6.7`, `typescript@~6.0.3`, Bun `1.3.11`.
- CRITICAL: `drizzle-orm/expo-sqlite` transitively imports `react-native/index.js` (`import typeof`), which crashes under `bun test`. Isolate ALL `expo-sqlite` and `drizzle-orm/expo-sqlite` imports inside `apps/mobile/src/data/expo-db.ts` ONLY. Do NOT re-export `expo-db.ts` from `index.ts` or import it in `schema.ts`, `db.ts`, `migrations.ts`, `repo.ts`, or tests.
- CRITICAL: `apps/mobile/tests/navigation.test.ts` forbids `fetch(`, `XMLHttpRequest`, and any URL string matching `http(s)://` anywhere in `apps/mobile/src/` (even inside comments). Do not write URLs in comments or code.
- Import shared ledger rules from `../../../../packages/core/src/index`.

## Requirements (incorporating `p1-plan-challenge`)

### 1. Schema (`apps/mobile/src/data/schema.ts`)
- Exact column, type, default, nullability, unique, and index parity with `server/src/schema.ts` for all 9 Muse tables: `accounts`, `transactions`, `budgets`, `net_worth_snapshots`, `settings`, `categories`, `subcategories`, `classification_rules`, `category_proposals`.
- On `transactions`, add the 3 mobile columns from `docs/ios-plan.md`:
  - `fingerprint: text("fingerprint").notNull().default("")` — **NON-UNIQUE** index (`idx_transactions_fingerprint`) so legitimate identical same-day expenses are never blocked.
  - `updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date())`
  - `originRef: text("origin_ref")` (nullable)
  - Note `accountId` / `toAccountId` reference `accounts.id` (nullable FK with `ON DELETE SET NULL`; `deleteAccount` archives `archived = 1` leaving transactions intact).
- Add all **7** separate new tables from `docs/ios-plan.md`:
  1. `chat_messages` (`id` PK autoincrement, `role` enum `user|assistant|tool`, `content_json`, `tool_call_id` nullable, `created_at`)
  2. `chat_summary` (`id` PK autoincrement, `upto_message_id` nullable FK -> `chat_messages.id ON DELETE SET NULL`, `summary_text`, `updated_at`)
  3. `attachments` (`id` PK autoincrement, `local_uri`, `sha256` indexed/unique, `ocr_text` default `""`, `ocr_confidence` nullable real/integer, `status` enum `queued|read|sent|done` default `queued`, `created_at`)
  4. `pending_actions` (`id` PK autoincrement, `tool_name`, `args_json`, `preview_json`, `status` enum `waiting|approved|declined|expired` default `waiting`, `created_at`)
  5. `statement_imports` (`id` PK autoincrement, `account_id` nullable FK -> `accounts.id ON DELETE SET NULL`, `period`, `file_name`, `created_at`)
  6. `statement_lines` (`id` PK autoincrement, `import_id` NOT NULL FK -> `statement_imports.id ON DELETE CASCADE`, `date`, `amount_cents`, `description`, `match_tx_id` nullable FK -> `transactions.id ON DELETE SET NULL`, `match_status` default `unmatched`)
  7. `outbox` (`id` PK autoincrement, `kind`, `payload_json`, `status` default `queued`, `tries` integer default `0`, `created_at`)
- Export `computeTransactionFingerprint(input: { date: string; amountCents: number; merchant: string }): string` (deterministic pure hash/string from normalized `date`, integer `amountCents`, trimmed/lowercased/collapsed `merchant`).

### 2. Dual-driver DB & Versioned Transactional Migrations (`db.ts`, `bun-db.ts`, `expo-db.ts`, `migrations.ts`)
- Define `RawSqlDriver` interface (`exec(sql)`, `getAll<T>(sql, params?)`, `getFirst<T>(sql, params?)`, `run(sql, params?)`, `transaction<T>(fn: () => T): T`) and `LedgerDb = { db: BaseSQLiteDatabase<"sync", unknown, typeof schema>; raw: RawSqlDriver }`.
- Both `openBunLedgerDb(filename?: string)` (`bun-db.ts`) and `openExpoLedgerDb(name?: string)` (`expo-db.ts`) MUST execute `PRAGMA foreign_keys = ON;` and verify `PRAGMA foreign_keys` returns `1` (throwing if disabled).
- `migrations.ts`: Define versioned `MIGRATIONS` array (v1 creates all 16 tables + indexes matching `schema.ts` identically, using `INTEGER PRIMARY KEY AUTOINCREMENT` on autoincrement tables) and `schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)`.
- `runMigrations(ledger, migrations?)` runs each unapplied migration inside an atomic SQLite transaction (`raw.transaction(...)`), rolling back cleanly on failure so interrupted/failed migrations leave `schema_migrations` and schema consistent and recover cleanly on retry.
- `ensureTaxonomySeeded(ledger)` seeds the 15 pure-Chinese base categories + subcategories from `@jledger/core` (`TX_TYPES`, `categoriesForType`, `CATEGORY_SEED`, `SUBCATEGORIES`) on first use ONLY, idempotent on repeated startups, and **never overwrites user-renamed `categories.display_name`**.
- Provide `runSqliteDriverSmokeTest(ledger)` exercising parameter binding, foreign key enforcement, and transaction rollback (callable on both Bun tests and native iOS `expo-sqlite`).

### 3. Muse-parity Local Repository (`apps/mobile/src/data/repo.ts`)
Read `server/src/actions.ts` carefully for exact accounting parity and implement synchronous/async local repository functions accepting `LedgerDb`:
- Validation via `zod` (integer CAD cents within `[-100_000_000_00, 100_000_000_00]`, strict `YYYY-MM` month and `YYYY-MM-DD` real calendar date, reject `0`/`-0` amounts).
- `addTransaction` (manual entry, `status: "confirmed"` default, optional `"pending"` for test/inbox prep, `source: "manual"`, uses `@jledger/core` `normalizeRefundAmount`, rejects transfer without `toAccountId` or with `accountId === toAccountId`, validates lineItems sum === `amountCents` when `lineItems.length > 0`, computes `fingerprint`, updates `updatedAt`).
- `updateTransaction` (re-validates amount/refund/category/subcategory/lineItems sum, updates `fingerprint` and `updatedAt`, handles pending edits without affecting confirmed aggregates).
- `deleteTransaction`.
- `listFlow` (exact parity with `server/src/actions.ts` lines 2209-2286: month, date, type, category, subcategory including `"__none__"` and line-item match, query matching merchant/note/canonical key/Chinese displayName/subcategory/line-item name; returns both confirmed and pending rows ordered `date DESC, time DESC, id DESC`, plus a helper `computeConfirmedDayTotals(items)` computing day totals from confirmed rows only).
- `getMonthOverview` (exact parity with `server/src/actions.ts` lines 2289-2438: `totalIncomeCents`, `totalExpenseCents`, `netCashFlowCents`, `monthlyBudgetCents`, `categoryBudgets`, `byCategory`, `bySubcategory`, `incomeByCategory`, `pendingByCategory`, `dailyExpenses`, `dailyIncome`, plus `dailyRemainingCents` computed cleanly when monthly budget is set for current month).
  - Strict rules: `pending` excluded from ALL confirmed totals; `transfer` excluded from income & expense; refunds are negative expenses netting original category & subcategory (including when refund exceeds month's spending -> negative net expense, NEVER income!).
- `setMonthlyBudget`, `setCategoryBudget`.
- `getNetWorth`, `getNetWorthHistory`, `recordNetWorthSnapshot` (accepts optional `now?: Date` and `timeZone?: string` defaulting to local calendar month so Toronto midnight crossing is deterministic and testable; never backfills other months), `addAccount`, `calibrateAccount`, `deleteAccount` (archives `archived = 1`, preserves transactions).
- Category & subcategory management matching `server/src/actions.ts` lines 3162-3540: `listCategories`, `createCategory`, `renameCategory`, `mergeCategories`, `deleteCategory` (reject system categories), `createSubcategory`, `renameSubcategory`, `mergeSubcategories`, `deleteSubcategory`.
- Export `formatLocalDate(date: Date, timeZone?: string): string` / `formatLocalMonth(date: Date, timeZone?: string): string` using `Intl.DateTimeFormat` (`en-CA`) so Toronto (`America/Toronto`) midnight crossings never drift to UTC!

### 4. Tests (`schema-migrations.test.ts`, `repo-parity.test.ts`)
Run on real in-memory SQLite (`openBunLedgerDb(":memory:")`):
- `schema-migrations.test.ts`:
  - Fresh DB creation creates all 16 tables + `schema_migrations`, `PRAGMA foreign_keys = 1` verified, FK violation rejected, `runSqliteDriverSmokeTest` passes (param binding + rollback).
  - Repeated startup (`runMigrations` + `ensureTaxonomySeeded`) is idempotent and preserves a user-renamed `categories.display_name`.
  - Simulated interrupted/failing migration rolls back atomically and succeeds on retry with fixed migration.
  - Non-unique `transactions.fingerprint` allows two identical same-day expenses without error while storing identical fingerprints.
- `repo-parity.test.ts`:
  - Seed DB from `scripts/seed-fake.ts` (`generateFakeSeed()`) and assert hardcoded expected monthly **net expenses** (`2399-12`: `12345`, `2400-01`: `5705`, `2400-02`: `5678`), monthly income (`250000`, `251000`, `252000`), `pending` (`6789`) excluded from confirmed overview/daily/net-worth totals (visible in `pendingByCategory` and `listFlow`), `transfer` (`40000`) excluded from income/expense while updating both account balances!
  - Assert daily, monthly, category, subcategory, budget, and net-worth results independently (including credit card & liability balance delta signs, `calibrateAccount`, `deleteAccount` archive behavior).
  - Counterexamples & edge cases:
    - Refund exceeding month's original-category spending -> negative category total & negative net expense, `totalIncomeCents === 0`.
    - Already-negative refund (`amountCents: -2345`, `isRefund: false`) AND flagged positive refund (`amountCents: 2345`, `isRefund: true`).
    - Zero amounts (`0`, `-0`), non-integer cents, mismatched line-item sum -> rejected.
    - Pending edits and pending deletions leave all confirmed totals & net worth completely unchanged.
    - Toronto midnight crossing: `new Date("2026-02-01T04:30:00Z")` in `America/Toronto` formats as `2026-01-31` / `2026-01`, NOT `2026-02-01` / `2026-02`!
    - Category CRUD: create, rename (preserved on re-seed), merge (migrates transactions & budgets), delete system category rejected.
  - Prove negative control / mutation detection in your final summary (how you verified tests catch a regression).

## Verification commands (run in `apps/mobile`)
- `bun run typecheck` (exit 0)
- `bun test ./tests` (all tests pass, 0 fail)
Summarize changed files, exact command output, test/assertion counts, and negative-control verification.
