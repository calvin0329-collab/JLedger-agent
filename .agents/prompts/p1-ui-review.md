You are codex:astra (gpt-6.3-astra, high). Read-only L3 cross-family code review (`p1-ui-review`) of Neon's `p1-ui` implementation for JLedger iOS P1. Do NOT modify any files or run tests/commands that write.

## Coordinator-verified facts
- `packages/core`: `typecheck` exit 0, 120 pass, 4 snapshots.
- `apps/mobile`: `typecheck` exit 0, `bun test ./tests` 79 pass / 515 assertions across 6 files, `expo install --check` up to date, `expo export --platform ios` bundled 1,495 modules + 24 assets.
- `scripts`: `sync-core.ts --check` pass, `seed-fake.test.ts` 3 pass.
- Protected Muse paths diff vs `703d844`: `client/src/lib.ts` only.

## Files to inspect (ONLY these)
- `apps/mobile/src/utils/importGuard.ts`
- `apps/mobile/src/utils/nativeFiles.ts`
- `apps/mobile/src/hooks/LedgerProvider.tsx`
- `apps/mobile/src/hooks/useLedgerData.ts`
- `apps/mobile/src/components/MonthSwitcher.tsx`
- `apps/mobile/src/components/TransactionModal.tsx`
- `apps/mobile/src/components/TransactionDetailModal.tsx`
- `apps/mobile/src/components/SettingsModal.tsx`
- `apps/mobile/app/_layout.tsx`
- `apps/mobile/app/(tabs)/_layout.tsx`
- `apps/mobile/app/(tabs)/overview.tsx`
- `apps/mobile/app/(tabs)/inbox.tsx`
- `apps/mobile/app/(tabs)/flow.tsx`
- `apps/mobile/app/(tabs)/budget.tsx`
- `apps/mobile/app/(tabs)/networth.tsx`
- `apps/mobile/src/core.ts`
- `apps/mobile/src/theme.ts`
- `apps/mobile/tests/ui-p1.test.ts`

## Numbered L3 checkpoints
1. **Destructive JSON import safety (L3)**: Does `SettingsModal.tsx` + `importGuard.ts` strictly validate before confirmation, show exact backup counts & replace warning, require explicit confirmation (`confirmed: true`), never silently overwrite on file pick, invalidate all queries after replace, and leave existing DB untouched on invalid/canceled/failed import?
2. **SQLite startup & driver parity**: Does `LedgerProvider.tsx` safely run `openExpoLedgerDb`, `runMigrations`, `ensureTaxonomySeeded`, and `runSqliteDriverSmokeTest` without double-init leaks, unguarded errors, or runtime crashes on iOS?
3. **Accounting & money UI integrity**: Do `TransactionModal`, `overview`, `flow`, `budget`, and `networth` preserve integer CAD cents, refund negative-expense semantics, line-item sum enforcement, confirmed-only day totals, and pure-Chinese display names? Watch for subtle UI bugs (stale state on modal reopen, wrong sign on refund edit, unawaited mutations swallowing errors, date/month mismatches, empty-state edge cases).
4. **Expo 58 file/share/picker APIs & navigation rules**: Check `nativeFiles.ts` against Expo 58 `expo-file-system` (`File`, `Paths`), `expo-sharing`, `expo-document-picker`, and check JLedger Product Iron Rules (pure Chinese, no backend jargon, no small text on overview category rows, tapping bottom tab returns to root).

Respond in English <=350 words using the standard review table:
- `VERDICT: PASS` or `VERDICT: FAIL`
- Table: `| # | Severity (critical/major/minor) | File:line | Defect | Recommended fix |`
- `Categories:` tags (`compat`, `test`, `infra`, `spec`, `boundary`, or `none`).
Only fail on genuine critical/major defects (defer minor/cosmetic suggestions).
