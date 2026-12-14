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
| Muse disposable copy | BLOCKED | Muse desktop app is available. Approval to publish to a disposable Space is pending. Build-package resolution, all five pages, monthly totals and migration behavior remain unverified. |
