# Reviews (cross-family)

<!--
## <task-id> — review 1 — <reviewer> (<model>/<effort>) — <date>
VERDICT: PASS | FAIL | BLOCKED
| # | Severity | File:line | Defect | Recommended fix |
|---|---|---|---|---|
Evidence inspected:
-->
## p0-plan-challenge — Antigravity Carbon (requested medium), 2026-12-14
VERDICT: REVISE
Categories: compat, test, infra, spec, boundary
The read-only run exited 0. xflow did not report an actual model ID or effort. Probe rootDir first, freeze the private refund helper, configure Metro explicitly and keep Mac/Muse verification open. Coordinator confirmed TS6059 with TypeScript 5.6.3 on a temporary mirror. Baseline root typecheck already fails TS2688 for bun-types, react and react-dom before extraction. Use the plan's mirror fallback with a drift check.
## p0-parity - review 1 - gemini:reviewer (gemini-4-carbon-high/high) - 2026-12-14
VERDICT: FAIL
| # | Severity (critical/major/minor) | File:line | Defect | Fix |
|---|---|---|---|---|
| 1 | critical | [muse-contract.test.ts:26-39](../packages/core/tests/muse-contract.test.ts#L26-L39) | Unfrozen exports (24 server, 42 client), `SUBCATEGORIES` (wiping to `{}` passes lines 38, 112-117), and divergent constants (`CATEGORY_SEED` vs `CATEGORY_META`, `ALL_CATEGORIES`, `TX_TYPES`, `ACCOUNT_KINDS`, `ACCOUNT_KIND_LABELS`, `LEGACY_CATEGORY_DISPLAY_NAMES`, `DOMAIN_SIGNALS`, `NEW_CATEGORY_*`, `FIXED_BUDGET_CATEGORIES`, `WEEKDAY_LABELS`). | Assert sorted `Object.keys` for both modules, snapshot `SUBCATEGORIES` + valid `isValidSubcategory("Groceries", "肉类")`, and pin server/client constants separately. |
| 2 | major | [muse-contract.test.ts:90-205](../packages/core/tests/muse-contract.test.ts#L90-L205) | Untested pure exports: `server.isAssetKind`, `client.splitLabel`, `isFixedBudgetCategory`, `isBudgetPaidOff`, `budgetBarColor`, `categoryMeta`, `categoryLabel`, `lineItemMeta`, `monthLabel`, `monthTitle`, `monthShort`, `weekdayOf`, `dayHeading`. | Add synthetic assertions for every pure helper (mock time via `setSystemTime` or check export-only for wall-clock helpers). |
| 3 | major | [muse-contract.test.ts:41-87](../packages/core/tests/muse-contract.test.ts#L41-L87) | Uncovered branches: `findRefundPairs` (173-205) no-keyword Latin-token match vs `club`/`member`/`charge`/CJK rejection, nearest-date single-use, type/category mismatch; `costco` split, club activity-vs-lesson, `club gear`/`intersections`, standalone bank-fee basis, note-only low-confidence `keywordCategorySuggestion`. | Add boundary cases for each branch. |
Categories: boundary, test, compat, spec
Skipped execution (read-only); risk: unmocked wall-clock helpers flake.

## p0-parity - review 2 - gemini:neon (gemini-4-neon-high/high) - 2026-12-14
VERDICT: PASS
| # | Severity (critical/major/minor) | File:line | Defect | Fix |
|---|---|---|---|---|
| - | - | - | None. All 3 prior FAIL items and TS2769 are resolved: runtime exports and all 23 constants (including `Set` serialization and `SUBCATEGORIES`) are pinned via deterministic snapshots; missing server/client pure helpers and local-noon `setSystemTime` (`try/finally` reset) paths are covered; keyword confidence, Costco split, club/bank fee branches, and token/nearest/single-use/mismatched refund matching are covered; `dues` is typed as `server.SpecificContentSuggestion`. | - |
Categories: test, compat

## p0-seed - review 1 - gemini:neon (gemini-4-neon-medium/medium) - 2026-12-14
VERDICT: PASS
| # | Severity (critical/major/minor) | File:line | Defect | Fix |
|---|---|---|---|---|
| - | - | - | No defects found. | - |
Categories: none

## p0-app - review 1 - codex:astra (gpt-6.3-astra/medium) - 2026-12-14
VERDICT: PASS
| # | Severity (critical/major/minor) | File:line | Defect | Fix |
|---|---|---|---|---|
| 1 | minor | apps/mobile/tests/navigation.test.ts:123 | The Metro isolation test checks path inclusion only. Additional dependency search paths could pass unnoticed. | Assert the exact configured `nodeModulesPaths` array. |

Categories: test, infra
## p0-core - review 1 - gemini:neon (gemini-4-neon-high/high) - 2026-12-14
VERDICT: PASS
| # | Severity (critical/major/minor) | File:line | Defect | Fix |
|---|---|---|---|---|
| 1 | minor | packages/core/src/ledger.ts:1 | Unused `type TxType` import can fail downstream consumers with `noUnusedLocals: true` importing `src/ledger.ts` directly. | Remove `type TxType` from the import list. |
Categories: compat

## p0-gate — Mac verification — 2026-12-14

VERDICT: BLOCKED

Coordinator verification on Apple Silicon, macOS 15.7.4, at `9cd21f0` against the Windows handoff and Muse baseline `703d844`.

| Check | Result | Evidence |
|---|---|---|
| Frozen installs | PASS | `bun install --frozen-lockfile` succeeded in `packages/core` and `apps/mobile` using temporary Node 24.13.1 and Bun 1.3.11. |
| Unit tests and snapshots | PASS | Core 120 tests, 204 assertions, 4 snapshots. Mobile 10 tests, 71 assertions. Seed script 3 tests, 97 assertions. Totals of 133 tests, 372 assertions and 4 snapshots match Windows. |
| Local typechecks and parity | PASS | Both package typechecks and standalone strict script typecheck exited 0. `bun x expo install --check` reported up-to-date dependencies. `bun scripts/sync-core.ts --check` confirmed the constants mirror. |
| Protected Muse paths | PASS | The only protected-path diff from `703d844` is the planned `client/src/lib.ts` re-export. Root configuration, install/upgrade prompts, migrations and server files have no diff. |
| iOS JS export | PASS | `npx expo export --platform ios` bundled 1,174 modules and 24 assets. Module and asset counts and 412,860 asset bytes match Windows. Mac bytecode was 2,598,347 bytes versus 2,598,332 on Windows. |
| iOS Simulator | BLOCKED | `npx expo run:ios` completed Expo prebuild and exited 1 before native compilation. `xcode-select` points to Command Line Tools, `xcrun` cannot find `simctl`, and `pod` is unavailable. Device, runtime, default 总览 at `$0.00`, five-tab navigation, light/dark appearance, safe areas and screenshots are pending. |
| Muse root typecheck | BLOCKED | `bun run typecheck` on this Mac exited 2 on both revisions with identical `TS2688` errors for `bun-types`, `react` and `react-dom`. Typecheck with the genuine Muse SDK is pending. |
| Muse disposable copy | BLOCKED | The owner deferred test-copy publication for this round. Build-package resolution, all five pages, monthly totals and migration behavior remain unverified. |

## p0-gate — iOS Simulator acceptance — 2026-12-14

VERDICT: PASS

Coordinator acceptance completed by Antigravity (Gemini 4 Neon) after taking over from Codex (quota exhausted after building and launching `com.jledger.app` on the booted simulator). Verified on Apple Silicon (`arm64`), macOS 27.3 (`26C62`), Xcode 27.3 (`27C47`), iOS 27.3 (`24C64`) Simulator (`iPhone 18 Pro`), CocoaPods 1.17.0, Node 24.13.1, and Bun 1.3.11.

| Check | Result | Evidence |
|---|---|---|
| Core tests & typecheck | PASS | `packages/core`: `bun run typecheck` exit 0; `bun test` passed 120 tests, 204 assertions, 4 snapshots. Zero React/DB/Muse/Expo dependencies in `packages/core/package.json`. |
| Mobile tests & Expo deps | PASS | `apps/mobile`: `bun run typecheck` exit 0; `bun test ./tests` passed 10 tests, 71 assertions (note: passing `./tests` avoids scanning generated `ios/Pods` after prebuild); `bun x expo install --check` reported dependencies up to date. |
| Constants mirror & seed | PASS | `bun scripts/sync-core.ts --check` passed; `bun test ./scripts/seed-fake.test.ts` passed 3 tests, 97 assertions. Combined total: 133 tests, 372 assertions, 4 snapshots. |
| Protected Muse paths | PASS | `git diff --stat 703d844` on protected paths shows only the planned `client/src/lib.ts` re-export; `package.json`, `bun.lock`, `space.json`, `drizzle/`, `server/`, `docs/install-prompt.txt`, and `docs/upgrade-prompt.txt` have zero diff. |
| Default route & core render | PASS | Expo dev client (`com.jledger.app`, runtime `exposdk:58.0.0`) launches on `总览` and renders `本月支出` = `$0.00` via `@jledger/core` `fmtMoney(0)`. |
| Five Chinese tabs & navigation | PASS | Verified exact tab order (`总览`, `收件箱`, `流水`, `预算`, `净值`), switching across all five tabs, active tab highlight/icon state, and returning to `总览`. |
| Light & dark appearance | PASS | Verified all five tabs in both light and dark simulator appearances; text contrast, card surfaces, tab bar colors, and status bar legibility are clean. |
| Safe areas | PASS | Top status bar / Dynamic Island clearance and bottom Home Indicator / tab bar clearance verified across all five tabs in both appearances with no clipping or overlap. |
| Muse root typecheck & disposable copy | DEFERRED | Explicitly deferred by owner to keep focus on iOS; non-blocking for P0/P1. |

### Simulator screenshots (`iPhone 18 Pro`, iOS 27.3)

| Tab | Light | Dark |
|---|---|---|
| 总览 (`$0.00`) | [light-01-overview.png](evidence/p0-gate/light-01-overview.png) | [dark-01-overview.png](evidence/p0-gate/dark-01-overview.png) |
| 收件箱 | [light-02-inbox.png](evidence/p0-gate/light-02-inbox.png) | [dark-02-inbox.png](evidence/p0-gate/dark-02-inbox.png) |
| 流水 | [light-03-flow.png](evidence/p0-gate/light-03-flow.png) | [dark-03-flow.png](evidence/p0-gate/dark-03-flow.png) |
| 预算 | [light-04-budget.png](evidence/p0-gate/light-04-budget.png) | [dark-04-budget.png](evidence/p0-gate/dark-04-budget.png) |
| 净值 | [light-05-networth.png](evidence/p0-gate/light-05-networth.png) | [dark-05-networth.png](evidence/p0-gate/dark-05-networth.png) |

## p1-plan-challenge — codex:astra (gpt-6.3-astra/medium) — 2026-12-14

VERDICT: REVISE
Categories: compat, test, infra, spec, boundary

- **Schema fidelity**: Require an explicit mapping of all 9 Muse tables (defaults, nullability, indexes, foreign keys, deletion behavior), confirm the 7 additional tables against spec, and define `fingerprint` uniqueness & collision handling before migration design.
- **Migration & driver parity**: Use versioned, transactional migrations; test fresh creation, repeated startup, interrupted migration recovery, and preservation of user-renamed categories. Enable & verify foreign keys on both drivers (`expo-sqlite` and `bun:sqlite`). Run a native SQLite smoke test (rollback + parameter binding) before building the full UI.
- **Accounting parity**: Specify fixture amounts as expected monthly net expenses; assert daily, monthly, category, budget, and net-worth results independently. Test refund exceeding month's original-category spending, already-negative refunds, zero amounts, Toronto midnight crossing, and verify pending edits/deletions leave aggregates unchanged.
- **Import integrity**: Define replace vs merge semantics and supported schema versions; reject malformed rows, duplicate IDs, orphan references, unsafe cent values; verify rollback preserves existing data; round-trip deleted high IDs while preserving `AUTOINCREMENT`; define whether attachment bytes accompany metadata.
- **Ordering & review**: Separate destructive import from ordinary repository acceptance; classify UI import confirmation & replacement logic as L3; require independent high-effort review of any coordinator-authored L3 gate code; confirm simulator availability before scheduling the native gate.

## p1-schema-repo — review 1 — gemini:neon (gemini-4-neon-high/high) — 2026-12-14

VERDICT: FAIL

| # | Severity | File:line | Defect | Recommended fix |
|---|---|---|---|---|
| 1 | major | [repo.ts:579-586](../apps/mobile/src/data/repo.ts#L579-L586) | `deleteCategory` moves transactions to `fallback` and clears `subcategory`, but leaves old category `lineItems[].subcategory` values intact; subsequent `updateTransaction` on a migrated row fails subcategory validation. | Scrub non-`TAX_SUBCATEGORY` `lineItems[].subcategory` to `""` (matching `mergeCategories`) and add a regression test calling `updateTransaction` after `deleteCategory`. |
| 2 | major | [repo.ts:495-505](../apps/mobile/src/data/repo.ts#L495-L505) | `createCategory` only checks active (`archived = 0`) categories; creating a category with the same name as a previously merged/archived custom category crashes with raw SQLite `UNIQUE constraint failed: categories.name`. | Query all categories (including archived) by `name` or reactivate/unarchive cleanly (or throw a clear Chinese duplicate error) and test `mergeCategories` followed by `createCategory` with the same name. |
| 3 | minor | [expo-db.ts:28](../apps/mobile/src/data/expo-db.ts#L28) | `sqlite.execSync("ROLLBACK")` inside `catch` is unguarded; if SQLite already auto-rolled back, a secondary error masks the original exception. | Wrap `ROLLBACK` in a nested `try { ... } catch {}`. |
| 4 | major | [schema-migrations.test.ts:55-93](../apps/mobile/tests/schema-migrations.test.ts#L55-L93) | `tsc --noEmit` fails with 2 `TS2769` errors (`on_delete: string | undefined` and `readonly string[]` from `SUBCATEGORIES`). | Default `on_delete` to `key.onDelete?.toUpperCase() ?? "NO ACTION"` and copy `[...(SUBCATEGORIES[row.name] ?? [])]`. |
| 5 | major | [repo-parity.test.ts:63-67](../apps/mobile/tests/repo-parity.test.ts#L63-L67) | Failing test expects `fake-tx-jan-refund` under `"未细分"`, but `scripts/seed-fake.ts` assigns `subcategory: "蔬菜水果"`, so `repo.ts` correctly nets `bySubcategory` to `5705` under `"蔬菜水果"`. | Update expected January `bySubcategory` to `[{ category: "Salary", subcategory: "工资", totalCents: 251000 }, { category: "Groceries", subcategory: "蔬菜水果", totalCents: 5705 }]`. |

Categories: boundary, compat, test
Evidence inspected: full read of `schema.ts`, `db.ts`, `bun-db.ts`, `expo-db.ts`, `migrations.ts`, `repo.ts`, `index.ts`, `schema-migrations.test.ts`, `repo-parity.test.ts`, plus `tsc --noEmit` (2 errors) and `bun test ./tests` (18 pass, 1 fail). Note: `getMonthOverview` `dailyRemainingCents` and `mergeCategories` were verified against `client/src/Overview.tsx:591-599` and `server/src/actions.ts:3273-3317` and match Muse parity.

## p1-schema-repo — review 2 — gemini:neon (gemini-4-neon-high/high) — 2026-12-14

VERDICT: PASS

| # | Severity | File:line | Defect | Recommended fix |
|---|---|---|---|---|
| - | - | - | None. All 5 review-1 FAIL items are resolved: `deleteCategory` (`repo.ts:577-601`) scrubs non-`TAX_SUBCATEGORY` `lineItems[].subcategory` to `""`; `createCategory` (`repo.ts:492-511`) checks archived categories and returns localized Chinese error; `expo-db.ts:28-31` guards `ROLLBACK` in nested `try/catch`; `schema-migrations.test.ts` compiles cleanly under strict `tsc`; `repo-parity.test.ts` covers both regressions and reconciles January `bySubcategory` (`5705` under `蔬菜水果`). | - |

Categories: boundary, compat, test
Evidence inspected: `repo.ts:492-605`, `expo-db.ts:1-43`, `repo-parity.test.ts:1-75`, coordinator rerun of `packages/core` (120 pass), `apps/mobile` (`typecheck` exit 0, 21 pass / 248 assertions, `expo install --check` up to date), `scripts/sync-core.ts --check`, `scripts/seed-fake.test.ts` (3 pass), and protected-path diff vs `703d844`.

## p1-export-import — review 1 — gemini:neon (gemini-4-neon-high/high) — 2026-12-14

VERDICT: PASS

| # | Severity | File:line | Defect | Recommended fix |
|---|---|---|---|---|
| 1 | minor | [export.ts:40,60](../apps/mobile/src/data/export.ts#L40) | Non-blocking tightening deferred to P2/hardening: `validateLedgerExport` allows negative `income`/`transfer` amounts and non-positive `budgets.limitCents`, whereas `repo.ts` enforces positive values on writes. | Enforce `row.type !== "expense" => amountCents > 0` and `budgets.limitCents > 0` in a future hardening pass. |

Categories: boundary, compat, test
Evidence inspected: full read of `export.ts` (312 lines), `index.ts`, `export-import.test.ts` (416 lines); coordinator rerun passed all 199 tests / 750 assertions / 4 snapshots (`apps/mobile`: 76 tests / 449 assertions, `typecheck` exit 0, `expo install --check` up to date), protected Muse paths unchanged vs `703d844`. Verified all 16-table FK order, `sqlite_sequence` round-trip for deleted high IDs, pre-transaction validation & atomic rollback, `PRAGMA foreign_keys = 1` + `foreign_key_check`, and RFC-4180 CSV + formula-injection neutralization.

## p1-ui — review 1 — codex:astra (gpt-6.3-astra/high) — 2026-12-14

VERDICT: FAIL

| # | Severity (critical/major/minor) | File:line | Defect | Recommended fix |
|---|---|---|---|---|
| 1 | major | `SettingsModal.tsx:95–107,203,214` | A valid backup A remains confirmable after picking backup B is canceled or fails to read. Closing and reopening Settings also retains A. A subsequent confirmation can overwrite the ledger with the wrong backup. | Clear the preview before every pick and on dismissal. Prevent confirmation while reading. Add regression tests for these sequences. |
| 2 | major | `LedgerProvider.tsx:58–71` | Database initialization has no cleanup or ownership guard. Remounting repeats initialization, and failures after opening abandon the handle. [React Strict Mode](https://react.dev/reference/react/useEffect) also replays effects during development. | Establish explicit connection ownership and release handles on initialization failure and unmount using the [Expo SQLite lifecycle](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/). |
| 3 | major | `TransactionModal.tsx:97–103,145–149,197` | Editing reconstructs every line item using only name, subcategory and amount. Additional metadata displayed by `TransactionDetailModal.tsx:188–211` is omitted from the update payload, even for a note-only edit. | Preserve original line-item fields when constructing updates. Test metadata round-tripping. |
| 4 | major | `budget.tsx:78–105`, `networth.tsx:69–102,228`, `flow.tsx:343` | Budget and account writes can produce unhandled promise rejections. Archive, snapshot and transaction deletion silently discard mutation errors. Transaction details close before deletion succeeds. | Catch mutation failures, display actionable Chinese errors and close editors only after success. |
| 5 | major | `overview.tsx:29–47`, `networth.tsx:34–55,235–253` | Failed database queries render zero balances and empty-ledger states, presenting unavailable financial data as genuine values. | Distinguish loading, failure and successful empty results. Provide retry controls. |

Categories: boundary, infra, spec, test

## p1-ui — review 2 — codex:astra (gpt-6.3-astra/high) — 2026-12-14

VERDICT: FAIL

| # | Severity (critical/major/minor) | File:line | Defect | Recommended fix |
|---|---|---|---|---|
| 1 | major | `SettingsModal.tsx:76–81,87–88,143–155` | Dismissing Settings during an unresolved import resets the busy state. Reopening permits another pick, and the earlier mutation’s completion can clear the newer preview. | Include `confirmReplaceImport.isPending` in the busy guard and invalidate stale completion callbacks on dismissal. |
| 5 | minor | `flow.tsx:65,73–81,219–222` | `netWorthQuery` is excluded from loading, error and retry handling. Failed account lookup silently removes account names from transaction details. | Include `netWorthQuery` in all three query-state checks and retry handling. |

**Resolved:** #2 SQLite ownership and cleanup, #3 line-item metadata preservation, and #4 mutation rejection handling and success-dependent closure.

The original backup cancellation and picker-error paths are repaired, but the remaining busy-state race prevents full acceptance.

Read-only inspection completed. No files modified or tests executed. Coordinator verification accepted as supplied.

Categories: boundary, spec

## p1-ui — review 3 — codex:astra (gpt-6.3-astra/high) — 2026-12-14

VERDICT: PASS

| # | Severity (critical/major/minor) | File:line | Defect | Recommended fix |
|---|---|---|---|---|
| 1 | major | `importGuard.ts:104–122`, `SettingsModal.tsx:68–91,127–169`, `ui-p1.test.ts:145–148` | Resolved. Pending mutation blocks picking and confirmation after dismissal. Session checks prevent stale success and failure callbacks from clearing newer previews. | None |
| 5 | minor | `flow.tsx:77–84,218–229` | Resolved. `netWorthQuery` participates in loading, error propagation, and retry handling. | None |

Categories: none

Read-only inspection completed. Coordinator-provided verification accepted. Tests were not rerun.

## p1-gate — Native iOS Simulator acceptance — 2026-12-14

VERDICT: PASS

Environment: Apple Silicon `arm64`, macOS `27.3`, Xcode `27.3`, Simulator `iPhone 18 Pro` (`0059D7E5-8F13-4199-A5EC-C28AA9F9F5A2`, iOS `27.3`).

| Check | Scope | Result |
|---|---|---|
| Core tests & typecheck | `packages/core`: `bun run typecheck`, `bun test` | PASS (`120` pass, `0` fail, `4` snapshots, `204` assertions) |
| Mobile tests & typecheck | `apps/mobile`: `bun run typecheck`, `bun test ./tests`, `bun x expo install --check` | PASS (`83` pass, `0` fail, `551` assertions across 6 files; dependencies up to date) |
| Scripts & core sync | `bun scripts/sync-core.ts --check`, `bun test ./scripts/seed-fake.test.ts` | PASS (`3` pass, `0` fail, `97` assertions; combined total `206` tests, `852` assertions, `4` snapshots) |
| Protected Muse paths & hygiene | `git diff --check`, `git diff --stat 703d844 -- package.json bun.lock space.json drizzle server client docs/install-prompt.txt docs/upgrade-prompt.txt` | PASS (only `client/src/lib.ts` P0 re-export diff) |
| Native iOS rebuild & install | `expo prebuild --platform ios --clean --no-install`, `pod install`, `expo run:ios --device "iPhone 18 Pro" --no-bundler` | PASS (`Build Succeeded`, `0 error(s)`) |
| Native SQLite & live CRUD smoke | Settings check + manual `$23.50` (`买菜` / `蓝栗午市`) entry + relaunch/tab checks | PASS (`本地 SQLite 事务与外键保护正常`; `总览`/`流水` persisted & rendered accurately; pure Chinese; safe areas & light/dark contrast clean) |

Evidence screenshots (all inspected):
- [light-settings.png](evidence/p1-gate/light-settings.png)
- [light-01-overview.png](evidence/p1-gate/light-01-overview.png)
- [light-02-inbox.png](evidence/p1-gate/light-02-inbox.png)
- [light-03-flow.png](evidence/p1-gate/light-03-flow.png)
- [light-04-budget.png](evidence/p1-gate/light-04-budget.png)
- [light-05-networth.png](evidence/p1-gate/light-05-networth.png)
- [dark-01-overview.png](evidence/p1-gate/dark-01-overview.png)
- [dark-03-flow.png](evidence/p1-gate/dark-03-flow.png)
