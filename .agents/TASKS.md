# JLedger iOS work queue

| ID | Title | Level | Executor | Reviewer | Effort | Files owned | Deps | Status | Repairs |
|---|---|---|---|---|---|---|---|---|---|
| p0-plan-challenge | Challenge coordinator's P0 sequence | L2 | Codex coordinator | gemini:carbon | medium | read-only | main@703d844 | DONE | 0 |
| p0-parity | Capture both Muse contracts before extraction | L3 | codex:sol | gemini:neon RO high | medium | packages/core/tests | challenge | DONE | 1 |
| p0-core | Shared pure rules and compatible exports | L3 | codex:sol | gemini:neon RO high | medium | packages/core, scripts/sync-core.ts, server/src/constants.ts, client/src/lib.ts | p0-parity | DONE | 0 |
| p0-app | Expo dev client and five Chinese tabs | L2 | gemini:neon | codex:astra | medium | apps/mobile except AGENTS.md | agreed core API | DONE | 0 |
| p0-seed | Synthetic three-month fixtures | L2 | codex:sol | gemini:neon RO | medium | scripts/seed-fake* | challenge | DONE | 0 |
| p0-gate | Muse test copy and iOS Simulator checks | L3 | coordinator | gemini:neon RO | high | evidence only | all P0 code | BLOCKED (Mac toolchain, Muse test copy deferred) | 0 |

## P0 checkpoint · 2026-12-14

All four local deliverables passed review and local tests. Core and mobile strict typechecks passed, 133 tests green, iOS JS export succeeded. No native or Muse release. External checks below block P1/P3.

1. On a Mac with Xcode, use the mobile lockfile, run bun x expo run:ios in apps/mobile and open all five tabs. Check the default 总览 and $0.00, light/dark appearance, navigation and safe areas.
2. In the proper Muse builder environment, run root bun run typecheck with the genuine SDK. Locally TS2688 already existed on 703d844 and still occurs for missing bun-types, react and react-dom. Never install root dependencies on this Windows host.
3. With publication authorization use only a disposable Muse copy, via docs/install-prompt.txt. Compare the five views, synthetic monthly totals and absence of migration versus the original. Do not operate the live book. Record results and obtain acceptance before the next phase.

### Mac checkpoint · 2026-12-14

- Local checks reproduced the Windows baseline with Node 24.13.1 and Bun 1.3.11. All 133 tests, 372 assertions and four snapshots passed, along with core, mobile and script typechecks, the Expo dependency check and the constants mirror check. The iOS JavaScript export succeeded.
- Simulator acceptance remains open. `npx expo run:ios` completed prebuild and stopped before native compilation because full Xcode was unavailable. Install and configure Xcode, the iOS Simulator runtime and CocoaPods, then verify all five tabs, both appearances and safe areas and attach real simulator screenshots.
- Muse test-copy publication is deferred at the owner's direction for this round. Both the baseline and the branch return the same local `TS2688` errors. When Muse acceptance resumes, run the root typecheck in the genuine Muse builder and compare both revisions in a disposable Space with the same fictional fixture after test-copy publication is authorized. See [Mac verification evidence](REVIEWS.md#p0-gate--mac-verification--2026-12-14).

## Acceptance

- Challenge the plan only, no shell or writes. Identify concrete risks, tests and boundaries.
- Parity and core are L3 because a change in cents, refund signs or suggestions affects both ledgers. Snapshot both original modules separately with synthetic values, prove mutation detection. Run bun test in packages/core before and after, then bun run typecheck there. No silent unification of divergent functions. Preserve all original exports. Protect actions.ts.
- Mobile uses isolated dependencies. In apps/mobile run bun run typecheck, bun test and Expo dependency checks. Verify overview/inbox/flow/budget/networth and one real core result. Development build only.
- Seed must produce only fictional transactions for exactly three consecutive months without touching a database. Run bun test scripts/seed-fake.test.ts.
- Gate is L3 due to shared live ledger compatibility. Check protected paths vs 703d844, root bun run typecheck with Muse SDK, run all P0 checks, confirm totals and five pages on a disposable Muse copy and all five iOS tabs on a Mac. No publication without separate authorization. Missing evidence stays open.

## Dependency queue after P0

Each phase needs its own branch and PR and passing tests plus simulator evidence. See docs/ios-plan.md for scope and phase acceptance. Assign individual tasks before opening a phase.

| Phase | Needs | Delivery | Routing |
|---|---|---|---|
| P1 | P0 | Local ledger, exact totals, JSON round trip, CSV | Sol data, Neon UI |
| P2 | P1 | Inbox approval, balance checks, focus, learned rules | Sol logic, Neon UI |
| P3 | P0 | Auth, quota, proxy, bundle checks | Sol server, Neon login |
| P4 | P2 + P3 | Local agent, confirmation enforcement, OCR, evals | Sol tools, Neon chat |
| P5 | P2 | Statement matching, dedup and confirmed reconciliation | Sol matching, Neon UI |
| P6 | P3 + P4 | Subscription and TestFlight readiness | Sol entitlements, Neon UI |

Use read-only Neon via xflow dispatch for Sol and Astra for Neon. High cross-family review and coordinator acceptance on L3 (integrity, auth, concurrency, funds). Separate worktrees for concurrent work. Keep raw logs out of Git.
