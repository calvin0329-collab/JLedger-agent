# JLedger iOS work queue

| ID | Title | Level | Executor | Reviewer | Effort | Files owned | Deps | Status | Repairs |
|---|---|---|---|---|---|---|---|---|---|
| p0-plan-challenge | Challenge coordinator's P0 sequence | L2 | Codex coordinator | gemini:carbon | medium | read-only | main@703d844 | DONE | 0 |
| p0-parity | Capture both Muse contracts before extraction | L3 | codex:sol | gemini:neon RO high | medium | packages/core/tests | challenge | DONE | 1 |
| p0-core | Shared pure rules and compatible exports | L3 | codex:sol | gemini:neon RO high | medium | packages/core, scripts/sync-core.ts, server/src/constants.ts, client/src/lib.ts | p0-parity | DONE | 0 |
| p0-app | Expo dev client and five Chinese tabs | L2 | gemini:neon | codex:astra | medium | apps/mobile except AGENTS.md | agreed core API | DONE | 0 |
| p0-seed | Synthetic three-month fixtures | L2 | codex:sol | gemini:neon RO | medium | scripts/seed-fake* | challenge | DONE | 0 |
| p0-gate | iOS Simulator acceptance | L3 | coordinator | gemini:neon RO | high | evidence only | all P0 code | DONE | 0 |

## P1 work queue

| ID | Title | Level | Executor | Reviewer | Effort | Files owned | Deps | Status | Repairs |
|---|---|---|---|---|---|---|---|---|---|
| p1-plan-challenge | Challenge P1 local-ledger plan | L2 | coordinator (Neon) | codex:astra RO | medium | read-only | P0 DONE | DONE | 0 |
| p1-deps | Install P1 SQLite/Drizzle/Query/File deps in apps/mobile | L1 | coordinator | deterministic checks | low | apps/mobile/package.json, apps/mobile/bun.lock, apps/mobile/app.json | p1-plan-challenge | DONE | 0 |
| p1-schema-repo | Local SQLite schema, versioned migrations, and Muse-parity repository | L3 | codex:sol | gemini:neon RO high | medium | apps/mobile/src/data/schema.ts, db.ts, bun-db.ts, expo-db.ts, migrations.ts, repo.ts, index.ts, apps/mobile/tests/schema-migrations.test.ts, apps/mobile/tests/repo-parity.test.ts | p1-deps | DONE | 1 |
| p1-export-import | Versioned JSON export, atomic replace import, and RFC-4180 CSV export | L3 | codex:sol | gemini:neon RO high | medium | apps/mobile/src/data/export.ts, apps/mobile/src/data/index.ts, apps/mobile/tests/export-import.test.ts | p1-schema-repo | DONE | 0 |
| p1-ui | Five-tab local ledger UI, manual entry, categories, destructive import confirm | L3 | gemini:neon | codex:astra RO high | medium | apps/mobile/app/**, apps/mobile/src/components/**, apps/mobile/src/hooks/**, apps/mobile/src/utils/**, apps/mobile/src/core.ts, apps/mobile/src/theme.ts, apps/mobile/tests/ui-p1.test.ts | p1-export-import | DONE | 2 |
| p1-gate | Native iOS Simulator SQLite smoke + full P1 acceptance | L3 | coordinator | codex:astra RO high (if gate code) | high | evidence only | all P1 code | DONE | 0 |

## P1 checkpoint · 2026-12-14
- All P1 tasks (`p1-plan-challenge`, `p1-deps`, `p1-schema-repo`, `p1-export-import`, `p1-ui`, `p1-gate`) are `DONE` via `xflow` multi-model execution & read-only reviews.
- Native iOS Simulator (`iPhone 18 Pro`, iOS `27.3`) passed `expo-sqlite` migration/FK smoke, live `$23.50` CRUD persistence, light/dark rendering, and 8 visual screenshots archived under `.agents/evidence/p1-gate/`.
- Deterministic checks passed (`206` tests, `852` assertions, `4` snapshots) with protected Muse paths unchanged vs `703d844`.

## P0 checkpoint · 2026-12-14

All P0 deliverables and iOS Simulator acceptance are complete. Core and mobile strict typechecks passed, 133 tests (372 assertions, 4 snapshots) passed, and all five Chinese tabs passed visual and navigation verification in both light and dark modes on `iPhone 18 Pro` (iOS 27.3). P0 is closed and P1 is unblocked.

Screenshots and verification table are recorded in [REVIEWS.md](REVIEWS.md#p0-gate--ios-simulator-acceptance--2026-12-14).

### Quota note · 2026-12-14

- Codex primary 5-hour quota window reset on `2026-12-14 18:58:43 EST` (verified via minimal `codex exec` probe after `xflow doctor` passed with `/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS` on `PATH`). The 7-day secondary window remains at ~92% until `2026-12-19 01:12:17 EST`, so conserve Codex quota for `p1-plan-challenge` (Astra RO), `p1-schema-repo` / `p1-export-import` (Sol), and cross-family UI/gate review (Astra).

### 延后的 Muse 验收

负责人决定先专注 iOS。以下两项延后，不阻塞 P0 或 P1。

- **Muse 测试副本验收 · 延后**。恢复时确认副本独立且只含三个月的虚构数据，获得明确发布授权后，再比较两版的五个页面、月度合计和迁移行为。
- **Muse 根目录类型检查 / TS2688 · 延后**。基线 `703d844` 和 iOS 分支本机复测均缺 `bun-types`、`react` 和 `react-dom` 类型定义。真实 Muse SDK 构建环境中的复核待恢复。见 [Mac 验收记录](REVIEWS.md#p0-gate--mac-verification--2026-12-14)。

### Mac checkpoint · 2026-12-14

- Upgraded to macOS 27.3 (`26C62`), installed Xcode 27.3 (`27C47`), iOS 27.3 (`24C64`) Simulator runtime, Homebrew 7.0.21, and CocoaPods 1.17.0.
- Reproduced full deterministic suite with Node 24.13.1 and Bun 1.3.11: 133 tests, 372 assertions, 4 snapshots, core/mobile typechecks, Expo dependency check, constants mirror check, and protected-path diff check all passed. (Note: after Expo prebuild generates `apps/mobile/ios/Pods`, run `bun test ./tests` inside `apps/mobile` to avoid scanning `ios/Pods`.)
- Completed iOS Simulator acceptance on `iPhone 18 Pro` (iOS 27.3) with Expo dev build `com.jledger.app`: verified default `总览` at `$0.00`, all five tabs (`总览`/`收件箱`/`流水`/`预算`/`净值`), tab switching, light/dark modes, and safe areas. Saved all 10 screenshots in `.agents/evidence/p0-gate/` and linked them in [REVIEWS.md](REVIEWS.md#p0-gate--ios-simulator-acceptance--2026-12-14).

## Acceptance

- Challenge the plan only, no shell or writes. Identify concrete risks, tests and boundaries.
- Parity and core are L3 because a change in cents, refund signs or suggestions affects both ledgers. Snapshot both original modules separately with synthetic values, prove mutation detection. Run bun test in packages/core before and after, then bun run typecheck there. No silent unification of divergent functions. Preserve all original exports. Protect actions.ts.
- Mobile uses isolated dependencies. In apps/mobile run bun run typecheck, bun test and Expo dependency checks. Verify overview/inbox/flow/budget/networth and one real core result. Development build only.
- Seed must produce only fictional transactions for exactly three consecutive months without touching a database. Run bun test scripts/seed-fake.test.ts.
- Gate stays L3 due to shared ledger compatibility. Keep Muse protected files unchanged during iOS work. Changes to `packages/core` must pass the existing snapshot suite. Close P0 after documenting the five iOS tabs, both appearances and safe areas on a Mac simulator.

## Dependency queue after P0

For the current iOS work, commit and push each completed phase on `ios-p0`. Each phase needs passing tests and simulator evidence. See docs/ios-plan.md for scope and phase acceptance. Assign individual tasks before opening a phase.

| Phase | Needs | Delivery | Routing |
|---|---|---|---|
| P1 | P0 | Local ledger, exact totals, JSON round trip, CSV | Sol data, Neon UI |
| P2 | P1 | Inbox approval, balance checks, focus, learned rules | Sol logic, Neon UI |
| P3 | P0 | Auth, quota, proxy, bundle checks | Sol server, Neon login |
| P4 | P2 + P3 | Local agent, confirmation enforcement, OCR, evals | Sol tools, Neon chat |
| P5 | P2 | Statement matching, dedup and confirmed reconciliation | Sol matching, Neon UI |
| P6 | P3 + P4 | Subscription and TestFlight readiness | Sol entitlements, Neon UI |

Use read-only Neon via xflow dispatch for Sol and Astra for Neon. High cross-family review and coordinator acceptance on L3 (integrity, auth, concurrency, funds). Separate worktrees for concurrent work. Keep raw logs out of Git.
