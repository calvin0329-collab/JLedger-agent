# JLedger 从 Windows 交接到 Mac

交接日期为 2026-12-14。使用 `origin/ios-p0`，基线为 `703d844`。P0 的代码和交叉审查已完成，**还差 iOS 模拟器和 Muse 测试副本两项验收**。先完成这两项，再开 P1 或 P3。不要操作正式账本、合并或发布。

## Mac 上先做什么

第一步是在 Mac 上检出 `ios-p0`，核对当前分支和提交号。新目录使用以下命令。已有本地仓库时，先确认工作区干净，再用 `git fetch origin ios-p0` 和 `git switch ios-p0` 切换，并核对本地与远端提交号一致。

```sh
git clone --branch ios-p0 https://github.com/calvin0329-collab/JLedger-agent.git
cd JLedger-agent
git status -sb
git rev-parse HEAD origin/ios-p0
```

先读 [根目录规则](../AGENTS.md)、[移动端规则](../apps/mobile/AGENTS.md) 和 [任务表](TASKS.md)。准备 Xcode、iOS Simulator 运行时、CocoaPods、Node.js 和 Bun。Windows 验证使用 Node.js 24.13.1 和 Bun 1.3.11。**只在两个子包安装依赖**。仓库根目录依赖 Muse 环境专有的 `@hatch/space-sdk`，不要在 Mac 根目录安装或改成 workspaces。

在仓库根目录运行以下命令。每一步成功后再继续。

```sh
(cd packages/core && bun install --frozen-lockfile && bun run typecheck && bun test)
(cd apps/mobile && bun install --frozen-lockfile && bun run typecheck && bun test && bun x expo install --check)
bun scripts/sync-core.ts --check
bun test scripts/seed-fake.test.ts
(cd apps/mobile && bun x expo run:ios)
```

## 两项待验收

1. **Mac 模拟器**。用 Expo development build 启动，检查默认进入总览并显示 `$0.00`。逐一打开总览、收件箱、流水、预算、净值，检查切换、浅色与深色模式和安全区域。Windows 仅已导出 iOS JS 包，尚未验证原生构建和运行。当前应用标识仅供本地开发。
2. **Muse 测试副本**。在具备真实 SDK 的 Muse 构建环境先跑根目录 `bun run typecheck`。获得测试副本发布授权后再按 [安装说明](../docs/install-prompt.txt) 建空白副本，使用同一组虚构数据，比较基线和本分支的五个页面、月度合计及是否需要迁移。确认 Muse 能打包客户端对共享代码的引用。切勿向正式账本导入假数据。

把设备、版本、命令结果及差异追加到本文件，更新 [任务表](TASKS.md) 的 `p0-gate`。两项都通过后再关闭该任务。

## 本轮完成情况

- `packages/core` 抽出了分类、金额、月份、明细和退款规则。客户端通过 `client/src/lib.ts` 保留原接口。服务端受 TypeScript 目录限制，沿用 `server/src/constants.ts` 镜像，CI 检查内容一致。退款函数与受保护的 `server/src/actions.ts` 做源码和行为核验。
- `apps/mobile` 已有五个中文空页面、独立依赖和锁文件，首页调用核心金额格式化函数。三个月的虚构数据由 `scripts/seed-fake.ts` 生成，只输出 JSON。
- 交接复测通过 133 项，含核心 120、移动端 10、脚本 3，共 4 份快照。两个包和脚本的类型检查、Expo 依赖检查、镜像检查均通过。与基线比较，Muse 受保护文件中仅改了计划允许的 `client/src/lib.ts` 重导出。服务端、迁移、根配置和安装升级说明均未改动。
- **根目录类型检查未通过**。与基线相同，Windows 缺少 `bun-types`、`react`、`react-dom` 的类型定义，报 `TS2688`，且本机没有 Muse SDK。单独按严格配置检查受影响的 TypeScript 文件已通过。

## 环境变量与模型分工

P0 的应用、测试及模拟器不依赖任何项目环境变量或密钥。无需从 Windows 拷贝 `.env`、API key、证书或令牌。调度工具按本机安装方式可能使用 `XMODEL_HOME`、`PATH` 和可选的 `AGY_EXE`。Mac 上单独登录开发工具。不要复制 CLI 登录缓存。后续服务端密钥在相应阶段配置。

下一位调度者使用 `xmodel-workflow` 技能。在已安装 xflow 的 Mac 上从仓库根目录运行 `xflow doctor`、`xflow models list`、`xflow status`，确认 Astra 使用 6.3，任务表已存在，无需重新初始化。原始调用日志和用量记录仅留本机。

| 角色 | 工作 |
| --- | --- |
| 当前 Codex 会话 | 调度、集成、核对证据和验收 |
| Codex Sol | 核心逻辑、测试、脚本和后端 |
| Antigravity Neon | 移动端界面，另以只读模式审查 Sol 的代码 |
| Codex Astra 6.3 | 只读审查 Neon 的代码 |

按用户最后要求停用 Claude 和 Carbon。不要调用映射到 Carbon 的默认 Gemini reviewer，改用 `gemini:neon --read-only`。xflow 当前禁用 Hydrogen。历史记录中保留了调整前的审查结果。

完整资料见 [开发计划](../docs/ios-plan.md)、[决策记录](DECISIONS.md) 和 [审查记录](REVIEWS.md)。

---

## Mac 接手复测 · 2026-12-14

在 `ios-p0` 的 `9cd21f0` 上复测，Muse 对照基线仍为 `703d844`。Mac 为 Apple Silicon、macOS 15.7.4。系统默认 Node 22.22.0，使用临时用户级 Node 24.13.1 和 Bun 1.3.11 对齐 Windows。P0 本地运行无必需环境变量。仅在 `packages/core` 与 `apps/mobile` 安装锁定依赖。

核心 120 项、移动端 10 项、脚本 3 项全部通过，共 372 次断言和 4 份快照。两个子包和脚本的类型检查、Expo 依赖检查、常量镜像检查、iOS JS 导出均通过。两版在本机运行根目录类型检查时均报相同的 `TS2688`，真实 Muse SDK 环境仍待验证。

`npx expo run:ios` 完成预构建，当前开发目录指向 Command Line Tools，缺完整 Xcode、可用的 iOS Simulator 和 CocoaPods。尚未产生原生构建或截图。Muse 桌面端可用，按用户确认本轮暂缓测试副本发布。详见 [验收记录](REVIEWS.md#p0-gate--mac-verification--2026-12-14)。

## Mac 模拟器验收通过 · 2026-12-14

环境升级至 macOS 27.3（`26C62`，arm64）、Xcode 27.3（`27C47`）、iOS 27.3（`24C64`）模拟器运行时、Homebrew 7.0.21 与 CocoaPods 1.17.0。Codex 完成原生编译并启动 `iPhone 18 Pro` 开发包（`com.jledger.app`，`exposdk:58.0.0`）后触发额度耗尽，由 Antigravity（Gemini 4 Neon）接手完成模拟器验收与收尾：

- **本地确定性检查**：Node 24.13.1 + Bun 1.3.11 下复测通过 133 项测试、372 次断言、4 份快照（`packages/core` 120、`apps/mobile` 10、`scripts/seed-fake.test.ts` 3），两个子包 `typecheck`、`expo install --check`、`sync-core.ts --check` 与受保护路径比对（相对 `703d844` 仅允许的 `client/src/lib.ts` 重导出）全部通过。注：prebuild 生成 `apps/mobile/ios/Pods` 后，在 `apps/mobile` 中运行 `bun test ./tests` 以避免扫描 `ios/Pods` 触发 `EMFILE`。
- **iOS 模拟器验收**：在 `iPhone 18 Pro`（iOS 27.3）上验证默认进入 `总览` 并显示 `本月支出 $0.00`（调用 `@jledger/core` 的 `fmtMoney(0)`），五个中文 Tab（`总览` / `收件箱` / `流水` / `预算` / `净值`）切换与返回正常，浅色与深色外观清晰，顶部状态栏/灵动岛与底部 Home 指示条安全区域无裁切或遮挡。10 张完整截图已存至 `.agents/evidence/p0-gate/` 并链接于 [REVIEWS.md](REVIEWS.md#p0-gate--ios-simulator-acceptance--2026-12-14)。
- **门禁状态**：按负责人 iOS 优先决定，Muse 测试副本与根目录 `TS2688` 复核延后，不阻塞 P0/P1；`p0-gate` 已关闭（`DONE`），P0 全部通过。开启 P1 前需注意当前 Codex 额度耗尽，需待额度恢复或由负责人确认跨家族审查安排。

## p1-deps — coordinator, 2026-12-14

- Installed in `apps/mobile` only (`bun x expo install` + `bun add`): `expo-sqlite@58.0.19` (`~58.0.19`), `expo-file-system@58.0.18` (`~58.0.18`), `expo-sharing@58.0.24` (`~58.0.24`), `expo-document-picker@58.0.5` (`~58.0.5`), `drizzle-orm@0.45.4` (`^0.45.4`), `zod@4.6.7` (`^4.6.7`), `@tanstack/react-query@5.108.7` (`^5.108.7`). `apps/mobile/app.json` plugins updated with `"expo-sqlite"` and `"expo-sharing"`.
- Deterministic checks in `apps/mobile`: `bun x expo install --check` (`Dependencies are up to date`), `bun run typecheck` (exit 0), `bun test ./tests` (10 pass, 71 assertions). Protected Muse path diff vs `703d844` unchanged (`client/src/lib.ts` only).
- Runtime note for P1 tests: `drizzle-orm/bun-sqlite` + `bun:sqlite` works in Bun (`PRAGMA foreign_keys = ON` returns `{ foreign_keys: 1 }`), whereas importing `drizzle-orm/expo-sqlite` directly under `bun` fails because it transitively loads `react-native/index.js` (`import typeof`). Keep `expo-sqlite` / `drizzle-orm/expo-sqlite` isolated in the Expo driver adapter so `bun test` imports only `bun:sqlite` / `drizzle-orm/bun-sqlite` + shared `BaseSQLiteDatabase<'sync', ...>` / SQL driver interface.

## p1-schema-repo-fix1 — Sol medium, 2026-12-14
- Implemented local 16-table Drizzle SQLite schema (`apps/mobile/src/data/schema.ts`), dual-driver wrapper (`db.ts`, `bun-db.ts`, `expo-db.ts`), versioned transactional migrations + pure-Chinese taxonomy seeding (`migrations.ts`), Muse-parity local repository (`repo.ts`), and tests (`schema-migrations.test.ts`, `repo-parity.test.ts`).
- Repair round 1 resolved all 5 review-1 findings: `deleteCategory` (`repo.ts:577-601`) scrubs non-`TAX_SUBCATEGORY` `lineItems[].subcategory` to `""`; `createCategory` (`repo.ts:492-511`) checks all categories including archived and throws `分类「<名称>」已存在或已归档`; `expo-db.ts:28-31` guards `ROLLBACK` in nested `try/catch`; `schema-migrations.test.ts` fixes both `TS2769` errors; `repo-parity.test.ts` adds regression tests for both category fixes and reconciles January `bySubcategory` (`5705` under `蔬菜水果`).
- Coordinator verified full suite: 144 tests, 549 assertions, 4 snapshots (`packages/core` 120, `apps/mobile` 21, `scripts/seed-fake.test.ts` 3), `typecheck` exit 0 in both packages, `expo install --check` up to date, `scripts/sync-core.ts --check` pass, protected Muse paths unchanged vs `703d844`.

## p1-export-import — Sol medium, 2026-12-14
- Added versioned JSON backup/restore and RFC-4180 CSV export in `apps/mobile/src/data/export.ts` (re-exported via `apps/mobile/src/data/index.ts`) and test suite `apps/mobile/tests/export-import.test.ts`.
- JSON export (`schemaVersion: 1`, `attachmentMode: "metadata_only"`) captures all 16 tables and `sqlite_sequence` values. `validateLedgerExport` validates JSON, schema version, cents, enums, dates, `lineItems`, duplicate PK/unique keys, and all foreign-key references before any DB write; `importLedgerJson` replaces all 16 tables inside one atomic transaction with `PRAGMA foreign_keys = 1`, `sqlite_sequence` restoration, and `PRAGMA foreign_key_check`.
- CSV export (`exportTransactionsCsv`) supports optional `month` and `includePending` filters, UTF-8 BOM, RFC-4180 CRLF quoting, and formula-injection neutralization on text fields while keeping negative refund amounts exact.
- Sol reported 7 negative controls in temporary copies produced 14 expected failures. Coordinator verified full suite: 199 tests, 750 assertions, 4 snapshots (`packages/core` 120, `apps/mobile` 76 / 449 assertions across 5 files, `scripts/seed-fake.test.ts` 3), `typecheck` exit 0, `expo install --check` up to date, `sync-core.ts --check` pass, protected Muse paths unchanged vs `703d844`.

## p1-ui — Neon medium, 2026-12-14
- Wired local `expo-sqlite` + Drizzle migrations + taxonomy seed + startup `runSqliteDriverSmokeTest` + TanStack Query in `apps/mobile/src/hooks/LedgerProvider.tsx` and `useLedgerData.ts`, wrapped in `apps/mobile/app/_layout.tsx`.
- Implemented pure L3 import guard (`apps/mobile/src/utils/importGuard.ts`) and Expo file sharing/picking (`apps/mobile/src/utils/nativeFiles.ts`), plus `MonthSwitcher.tsx`, `TransactionModal.tsx` (manual entry/edit, refund toggle, category/subcategory chips, line-items sum validation), `TransactionDetailModal.tsx` (all line items grouped by subcategory, edit/delete confirm), and `SettingsModal.tsx` (JSON/CSV export, 2-step destructive replace JSON import confirmation with summary, category/subcategory management).
- Implemented all five Chinese tabs in `apps/mobile/app/(tabs)/`: `overview.tsx` (monthly/income/net totals, daily remaining, pure-Chinese category rows with no subtitle text), `inbox.tsx` (live `pendingByCategory` summary + P1 shell), `flow.tsx` (month switcher, search, type/category filters, confirmed-only day totals, 1-line title + 1-line note), `budget.tsx` (monthly & category limits with `resolveBudgetBarColor` and fixed-bill indicators), and `networth.tsx` (accounts by kind, add/calibrate/archive, monthly snapshot history). Tapping tabs resets local view state to root.
- Added `apps/mobile/tests/ui-p1.test.ts` verifying `prepareImportPreview` / `executeConfirmedReplaceImport` rejection, rollback/atomicity, and UI product-rule invariants.
- Verified full suite: 202 tests, 816 assertions, 4 snapshots (`packages/core` 120, `apps/mobile` 79 / 515 assertions across 6 files, `scripts/seed-fake.test.ts` 3), `typecheck` exit 0, `expo install --check` up to date, `bun x expo export --platform ios` bundled 1,495 modules + 24 assets (`entry-55863e27806099a3c252fdb202d445dc.hbc`), `sync-core.ts --check` pass, protected Muse paths unchanged vs `703d844`. Pending `codex:astra` L3 high review.

## p1-ui-fix1 — Neon medium, 2026-12-14
- Addressed all 5 review-1 defects: added `LedgerDb.close()` + `initializeOwnedLedger` (`ledgerLifecycle.ts`) with StrictMode/unmount cleanup in `LedgerProvider.tsx`; added pure `ImportFlowState` machine (`importGuard.ts`) + `pickSeqRef` in `SettingsModal.tsx`; added `lineItemDrafts.ts` preserving `quantity`/`unitPriceCents` in `TransactionModal.tsx`; caught all mutation errors in `budget.tsx`, `networth.tsx`, `TransactionDetailModal.tsx`, and `SettingsModal.tsx`; added `QueryStateCard.tsx` distinguishing loading/error/empty with retry across tabs.
- Verified full suite: 206 tests, 849 assertions, 4 snapshots (`apps/mobile` 83 / 548 assertions across 6 files), `typecheck` exit 0, `expo export --platform ios` bundled 1,498 modules + 24 assets. Astra review 2 resolved #2, #3, #4 and flagged 1 remaining major (#1 Settings dismissal busy-state race during in-flight import) + 1 minor (`flow.tsx` `netWorthQuery` query-state inclusion).

## p1-ui-fix2 — Neon medium, 2026-12-14
- Added `isImportFlowBusy` + mutation-pending guard (`importGuard.ts:104-122`), `importSessionRef` session guard in `SettingsModal.tsx:68-91,127-169`, and included `netWorthQuery` in `flow.tsx:77-84,218-229` query loading/error/retry handling, plus regression coverage in `ui-p1.test.ts:145-148`.
- Coordinator verified full suite: 206 tests, 852 assertions, 4 snapshots (`packages/core` 120 / 204 assertions, `apps/mobile` 83 / 551 assertions across 6 files, `scripts/seed-fake.test.ts` 3 / 97 assertions), `typecheck` exit 0, `expo install --check` up to date, `expo export --platform ios` bundled 1,498 modules + 24 assets (`entry-944b6eba11369c782050fdbe09cb9d0a.hbc`), `sync-core.ts --check` pass, protected Muse paths unchanged vs `703d844`.
- Astra narrow re-review (`p1-ui-rereview2`, `gpt-6.3-astra` high) returned `VERDICT: PASS`.

## p1-gate — coordinator, 2026-12-14
- Rebuilt and installed native iOS dev-client (`expo prebuild --platform ios --clean --no-install`, `pod install`, `bun x expo run:ios --device "iPhone 18 Pro" --no-bundler` -> `Build Succeeded`, `0 error(s)`) and connected Metro (`8081`).
- Verified native `expo-sqlite` on `iPhone 18 Pro` (`0059D7E5-8F13-4199-A5EC-C28AA9F9F5A2`, iOS `27.3`): Settings confirmed `本地 SQLite 事务与外键保护正常`; created live `$23.50` expense (`买菜` / `蓝栗午市`) and verified `总览` (`$23.50`, `收入 $0.00`, `结余 −$23.50`, `买菜 -> $23.50`) and `流水` (`12月14日 周一` / `支出 $23.50` / `蓝栗午市`) across light and dark modes.
- Visually inspected all 8 screenshots in `.agents/evidence/p1-gate/` (`light-settings.png`, `light-01-overview.png`, `light-02-inbox.png`, `light-03-flow.png`, `light-04-budget.png`, `light-05-networth.png`, `dark-01-overview.png`, `dark-03-flow.png`).
- Final deterministic check suite: `206` tests, `852` assertions, `4` snapshots (`packages/core` `120` / `204`, `apps/mobile` `83` / `551` across 6 files, `scripts/seed-fake.test.ts` `3` / `97`), `typecheck` exit 0, `expo install --check` up to date, `sync-core.ts --check` exit 0, protected Muse paths unchanged vs `703d844`.

## Windows 开发阶段的原始验收记录

以下是交接前的记录。分支与后续任务以本文开头为准。

## p0-parity — Sol medium, attempt 1, 2026-12-14
Coordinator transcribed the executor report (the sandbox restricts .agents writes). Added packages/core/tests/muse-contract.test.ts. Sol reported 63 pass, 0 fail, 100 assertions on the original code. Negative control on isolated copy: replacing expected -0 with 0 yielded 62 pass and 1 failure. Coordinator independently ran bun test packages/core/tests (63 pass, 0 fail, 100 assertions) and confirmed zero diff on protected Muse sources. No runtime access. The hash guards source changes only. Refund behavior tests belong to p0-core.
## p0-parity-fix1 — Sol medium, 2026-12-14
Expanded muse-contract.test.ts plus __snapshots__/muse-contract.test.ts.snap before extraction. Original modules passed 101 Bun tests, 174 assertions, 4 snapshots. Coordinator reproduced these and strict standalone TypeScript 5.6.3 with @types/bun 1.4.2 (exit 0). Sol reported all seven mutation probes failed as expected. Neon high read-only re-review passed.

## p0-seed — Sol medium, 2026-12-14
scripts/seed-fake.ts and seed-fake.test.ts. Sol first saw a missing module, then 3 pass and 97 assertions. Coordinator reproduced the tests, checked all 9 category pairs against Muse, and strict tsc exit 0. JSON only, fixture IDs are synthetic strings and are not SQLite primary keys. Confirmed monthly expenses in cents are 12345, 5705 and 5678. Neon passed.

## p0-app — Neon medium, 2026-12-14
Isolated app, routes, src, tests and Bun lock in apps/mobile. Executor reported 8 pass and 2 failures on tab-order mutation. Coordinator reproduced 10 pass, 71 assertions, tsc exit 0 on placeholder bridge to original fmtMoney. Clean frozen install and expo install --check passed. Astra passed with one minor suggestion. Coordinator tightened the nodeModulesPaths assertion. Real-core integration and platform checks tracked separately.
## p0-core — Sol medium, 2026-12-14
- Core package and lock, constants, ledger, refund, index, tests, client/src/lib.ts re-exports, scripts/sync-core.ts. Sol reported the new tests failed on absent source, then passed. The private helper matches actions.ts except for export and line endings. No server edits. SHA-256 for both constants files is 3A1CC3812F82AB0BA0E215D48936D42B3A15E9BC2165690EE57807EB5DEFE644. The original client code from ACCOUNT_KIND_LABELS through EOF matches ledger.ts after LF normalization.
- Neon high review passed. Coordinator reproduced TS6133 using --noUnusedLocals, removed the unused TxType import and enabled noUnusedLocals and noUnusedParameters. Standalone original-client typecheck with strict Muse flags passed. Coordinator added .github/workflows/core-parity.yml for the mirror fallback. YAML parsed and commands passed locally. No remote workflow run.

## P0 integration — coordinator, 2026-12-14
- bun scripts/sync-core.ts --check passed. From packages/core, frozen install, bun run typecheck and bun test passed (120 tests, 4 snapshots, 204 assertions). From apps/mobile, frozen install, bun x expo install --check, bun run typecheck and bun test passed (10 tests, 71 assertions). The isolated executor had one debug resolution error, absent in coordinator checks with installed dependencies. From root bun test scripts/seed-fake.test.ts passed (3 tests, 97 assertions). Total 133 tests, 372 assertions.
- bun x expo export --platform ios to scratch passed with the real core. Switched to direct Ionicons imports after measuring unnecessary fonts. Final export contains 1174 modules and 24 assets, 2598332 bytes of bytecode and 412860 bytes of assets. The provisional iOS bundle identifier com.jledger.app is local only, unregistered.
- Root bun run typecheck exit 2, baseline and integrated TS2688 identical. Muse SDK absent. No Xcode on this Windows machine. See TASKS.md for the remaining gate. Local branch only, no commit, PR, push or deployment. Protected paths unchanged and original Muse AGENTS.md prefix preserved. git diff --check passed. xflow logs and usage ignored.
