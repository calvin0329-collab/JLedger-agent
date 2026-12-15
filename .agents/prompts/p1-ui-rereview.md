You are codex:astra (gpt-6.3-astra, high). Read-only narrow re-review (`p1-ui-rereview`) of Neon's `p1-ui-fix1` repairs against the 5 prior FAIL items. Do NOT modify any files or run tests/commands that write.

## Coordinator-verified facts
- `packages/core`: `typecheck` exit 0, 120 pass, 4 snapshots.
- `apps/mobile`: `typecheck` exit 0, `bun test ./tests` 83 pass / 548 assertions across 6 files (including 7 tests in `ui-p1.test.ts`), `expo install --check` up to date, `expo export --platform ios` bundled 1,498 modules + 24 assets.
- `scripts`: `sync-core.ts --check` pass, `seed-fake.test.ts` 3 pass.
- Protected Muse paths diff vs `703d844`: `client/src/lib.ts` only.

## Prior 5 FAIL items & files to inspect
1. Stale backup A preview on pick B cancel/error/dismissal/busy: inspect `apps/mobile/src/utils/importGuard.ts`, `apps/mobile/src/components/SettingsModal.tsx`, `apps/mobile/tests/ui-p1.test.ts`.
2. SQLite connection ownership, failure cleanup, unmount/StrictMode cleanup: inspect `apps/mobile/src/data/db.ts`, `apps/mobile/src/data/bun-db.ts`, `apps/mobile/src/data/expo-db.ts`, `apps/mobile/src/utils/ledgerLifecycle.ts`, `apps/mobile/src/hooks/LedgerProvider.tsx`, `apps/mobile/tests/ui-p1.test.ts`.
3. Line-item metadata (`quantity`, `unitPriceCents`) round-trip on edit: inspect `apps/mobile/src/utils/lineItemDrafts.ts`, `apps/mobile/src/components/TransactionModal.tsx`, `apps/mobile/tests/ui-p1.test.ts`.
4. Unhandled mutation rejections & premature close on delete/save: inspect `apps/mobile/app/(tabs)/budget.tsx`, `apps/mobile/app/(tabs)/networth.tsx`, `apps/mobile/app/(tabs)/flow.tsx`, `apps/mobile/src/components/TransactionDetailModal.tsx`, `apps/mobile/src/components/SettingsModal.tsx`.
5. Distinguishing loading, query failure, and empty-ledger states with retry: inspect `apps/mobile/src/components/QueryStateCard.tsx`, `apps/mobile/app/(tabs)/overview.tsx`, `apps/mobile/app/(tabs)/networth.tsx`, `apps/mobile/app/(tabs)/inbox.tsx`, `apps/mobile/app/(tabs)/flow.tsx`, `apps/mobile/app/(tabs)/budget.tsx`.

Respond in English <=250 words:
- `VERDICT: PASS` or `VERDICT: FAIL`
- Table: `| # | Severity (critical/major/minor) | File:line | Defect | Recommended fix |`
- `Categories:` tags (`compat`, `test`, `infra`, `spec`, `boundary`, or `none`).
Narrow re-review only; check whether all 5 prior FAIL items are resolved without introducing regressions.
