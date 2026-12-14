# Building this web artifact

This directory is a web artifact — a TypeScript space: a React client in
`client/`, server actions in `server/src/actions.ts`, the schema in
`server/src/schema.ts`, and Drizzle SQL migrations in `drizzle/` (see
`space.json` for its runtime and slug).

Build, audit, and ship it only through the web-artifact tools your builder
instructions describe. Do not hand-edit the built bundle under
`~/workspace/ts-spaces/<slug>/.space-build/`, and do not `bun run build`:
neither publishes the artifact.

If you are not the builder subagent (for example, the main assistant landed
here), do not build from this directory. List the existing artifacts and
request a change by describing the edit — that spawns a builder to do the
work.

## This artifact's data

This artifact's data lives in `~/workspace/ts-spaces/<slug>/app.db`, managed by
the app. If you are the main agent, follow your own Artifacts instructions for
reading and changing a web artifact's records. Do not run sqlite or scripts
against `~/workspace/ts-spaces/<slug>/app.db`.

## JLedger 产品铁律（改代码前必读）
1. 用户只需要审批：分类的活 AI 全干，给确定建议进收件箱，不抛选择题；把握低标「待确认」说明原因。
2. 放行才入账：pending 不计任何统计（总览/预算/净值/日合计都不算）。
3. 智能分类：商户+内容+金额+历史习惯+用户规则一起判断；装不下自动提议新小类/大类，卡片标「新分类」，放行=建类+入账，改分类/拒绝=不建；克制建类（同类≥2次或金额重要，先查近义防重复）。
4. 自动学习：用户纠正/改名/合并存为个人规则立即生效，优先级：当次选择 > 用户规则 > 通用规则；不擅自改已放行历史账，整理方案做成待审批。
5. 三层明细：大类→小类→逐件明细，税费单列，明细合计必须等于总额否则禁止放行；没看到明细绝不编造。
6. 界面不说后端话：不出现「按明细细分 · N 个小类」「另 N 件」这类措辞；总览分类行无小字；列表标题短名一行、备注一行小字；点开按小类分组、标题下逐行列物品且全部列完；点底部 Tab 回该页根页面。
7. 金额以分存整数，CAD 两位小数；转账不计收支；示例数据绝不写入真实账本，预算/账户余额绝不编造。
8. 改动走 PR，说明改了什么、怎么验证；涉及统计口径的改动必须附对账验证。
<!-- xmodel:begin -->
<!-- Managed by xflow. Edit skill/RULES.md and run init-project --update. -->
# xflow collaboration rules

Claude Code, Codex and Antigravity (Gemini) share these rules. Each model acts only as its actual seat. Never impersonate a different model.

## 0. Principles

1. The current session coordinates, normally Claude Code. The coordinator sets the goal, splits work, defines acceptance criteria, integrates changes, handles approved commits and reports in the user's language. There is no separate dispatcher.
2. **Use a different model family for review** (Claude, GPT or Gemini). The only exception is L2 backend code written by Codex Sol and reviewed by Codex Astra. It requires a fresh context, a diff-only adversarial prompt and passing deterministic tests covering the change. L3 always requires another family. Other same-family reviews do not count.
3. Quota is a hard constraint. Use tests, lint and type checks for deterministic questions. Reserve model calls for judgment.
4. Evidence comes first. A claimed pass needs actual command output.

## 1. Seats

Keep model IDs and default efforts in `scripts/models.json` in the skill directory. Run `scripts/xflow.py` with Python 3.11+.

| Family | Command | Seats | Initial budget assumption |
|---|---|---|---|
| Gemini | `invoke-gemini` or a user-directed Antigravity session | Carbon for strategy, long documents, specifications and source evidence. Neon for frontend, browser and multimodal work. Reviewer uses Carbon read-only. Never dispatch Hydrogen. | Largest pool |
| GPT | `invoke-codex` | Sol for backend logic and tests. Astra for read-only code review. | Moderate |
| Claude | `invoke-claude` or Claude Code | Architect for design, interfaces and root causes. Reviewer for precise read-only checks. Fixer for narrow repairs. | Tightest |

These assumptions are starting points. Update this table and §2 when local measurements change.

## 2. Routing

| Work | Executor | Reviewer |
|---|---|---|
| Backend, logic, scripts and tests | Sol | L2 may use Astra under §0.2. Add a low-effort Gemini reviewer scan for hard-to-test shell, PowerShell, Git, filesystem, parser and migration work. L3 needs Gemini or Claude reviewer at high effort. |
| Same work when Codex is exhausted | Neon medium | Claude reviewer, or Astra if available |
| Frontend, UI, browser and multimodal | Neon | Astra |
| Architecture, interfaces and specs | Claude architect for complex work or Carbon | One challenge by another family, usually Astra or Gemini reviewer |
| Still failing after two repairs | Block and ask the user. If authorized to resume, Claude architect diagnoses and the original executor repairs. | Original reviewer |
| L1 config, styling or copy | Any eligible executor | Deterministic checks only |

## 3. Levels and review budget

| Level | Examples | Execution | Model review |
|---|---|---|---|
| L1 | Small configuration, styling and copy changes | low | None |
| L2 (default) | Features, APIs and bug fixes | medium | One cross-family review at medium, subject to §0.2 and the infrastructure scan in §2 |
| L3 | Authentication, funds, data integrity, concurrency or destructive operations | medium or high | One high-effort cross-family review plus coordinator acceptance |

Record the reason for L3 in `TASKS.md`. Use high effort only for specific tasks. Require explicit coordinator sign-off for xhigh or max.

Allow at most two repair rounds. Re-review only the prior FAIL items and the lines changed to address them. After two unsuccessful repairs mark BLOCKED and ask the user. Never repeat a full blind review or collect model votes on the same conclusion.

## 4. Quota and fallback

Exit codes are 0 for success, 2 for timeout, 3 for error, 4 for model or effort mismatch, 5 for quota, 6 for a read-only write violation and 7 for login required.

- On 5, record the reset time if known in `TASKS.md`. Avoid blind retries. Switch seats using the table and preserve cross-family review.
- On 6, mark FAIL and report the changes. Never revert without explicit user approval.
- On 7, ask the user to log in separately. Never handle credentials.

| Exhausted family | Execution fallback | Review fallback |
|---|---|---|
| Codex | Neon medium | Claude reviewer |
| Claude | Coordinate in Codex or Antigravity. Use Carbon for architecture. | Astra if the author is outside Codex, otherwise Gemini reviewer |
| Gemini | Sol | Claude reviewer |

If no eligible cross-family reviewer remains, pause until quota resets.

## 5. Workflow

1. The coordinator records ID, level, executor, reviewer, owned files, dependencies, acceptance criteria and test command in `.agents/TASKS.md`.
2. Fill `.agents/prompts/_task.template.md` and dispatch with the command in §1 and `--role`. Use sol, fixer, architect, carbon or neon as appropriate. Use reviewer or astra for read-only review.
3. The executor implements, runs tests and records changed files, commands and real output in `.agents/HANDOFF.md`.
4. The reviewer inspects the actual diff using `.agents/prompts/_review.template.md`. The coordinator records PASS, FAIL or BLOCKED in `.agents/REVIEWS.md`.
5. After PASS the coordinator verifies acceptance, makes one commit per task when authorized (`<task-id>: <summary>`) and reports to the user.

Run long tasks in the background with a timeout. Wait for completion notifications without polling.

## 6. Repository rules

- Git is the source of truth. Branch tasks from main.
- Change only owned files. Stop and consult the coordinator on overlap.
- Preserve others' uncommitted work. Use separate Git worktrees for parallel work.
- Never trade, deploy, push, publish or delete anything without explicit user approval. This includes force pushes.
- Never commit credentials, tokens, `.agents/USAGE.md` or `.agents/runs/`.

## 7. Evidence

Under `.agents/`, use `PROJECT.md` for goals and architecture, `TASKS.md` for the queue, `HANDOFF.md` for execution reports, `REVIEWS.md` for verdicts and `DECISIONS.md` for major choices. Keep prompts in `prompts/` and raw logs in `runs/`. Scripts record model, effort and token usage in `USAGE.md`. Never hand-edit usage or invent missing figures.

## 8. Dispatch safeguards

1. Use the user's language for reports and English for prompts, briefs and reviews. Leave historical records in their original language.
2. For nontrivial work the coordinator drafts a plan, gets one challenge from another family and seeks user approval. Claude or Codex can ask Neon or Carbon with `--read-only`. Gemini can ask Astra or Claude architect. Measure baselines before setting numerical targets.
3. Set `--project` to the workspace root for logs and `--work-dir` to the working directory. In Git projects the logs must be ignored.
4. Assume Sol's sandbox lacks network access and protects the work root's `.git`. Leave commits, rebases, fetches, approved pushes and pull requests to the coordinator. For Astra, scope any `--add-dir` narrowly and verify the vendor's actual permissions.
5. Choose reviewers by author family. A fresh context reduces author bias but related models may miss the same errors. Apply §0.2 strictly. Supplement infrastructure reviews with the §2 scan for quoting, path, encoding and validation mistakes. Use Astra for Neon. Never dispatch Hydrogen.
6. Before paying for review, verify changed files, source fidelity, links, parsing and tests with local checks.
7. Before opening or merging overlapping pull requests, test conflicts with `git merge-tree --write-tree`. Agree on merge order, rebase the later branch and use `--force-with-lease` only with explicit push approval.
8. If a FAIL concerns wording alone, ask the user after the first round.

## 9. Evolving the routing

Treat these seat profiles as hypotheses. Update them monthly using your own first-pass results, costs and review findings.

### 9.1 Seat profiles

- **Sol** handles backend logic with measurable L2 and L3 tests. Preserve its quota for implementation. Route copy, prompts and styling elsewhere.
- **Astra** checks logic and specifications quickly. Watch for missed quoting, encoding and infrastructure defects, especially on Sol changes.
- **Neon** handles frontend tasks and substitutes for Sol. Specify narrow boundaries, legacy cases and negative tests. Guard against overly broad regexes, tests that already pass and replays on live data. Keep read-only prompts inside the work directory. Plan mode alone cannot guarantee isolation.
- **Carbon and Gemini reviewer** handle strategy, long documents, routine non-Gemini reviews and infrastructure scans. Inline the specification because plan mode may lack external file access. Budget time for full reviews.
- **Claude reviewer** checks file and line evidence, regressions and whether new tests fail on old code. Keep prompts narrow. Reserve this seat for L3, Gemini work when Codex is exhausted and disputes.
- **Claude coordinator** focuses on architecture, integration, diagnosis and acceptance. Use local scripts for batch checks.
- **Hydrogen** is disabled.

### 9.2 Required executor prompt details

1. Show that each new regression test fails on old code and explain how you verified it.
2. Give concrete counterexamples for validation, parsing and time windows, including negative signs, units, old formats, late events and empty inputs.
3. Keep live data, real production dates and `.runtime/` off limits. Replay only on temporary copies.
4. Use separate Git worktrees for simultaneous writers and for concurrent writing and read-only review. Shared directories can produce false read-only violations.
5. State checkable acceptance facts such as test counts, replay outcomes and field values.

### 9.3 Efficient review

Choose the least costly eligible reviewer with available quota.

| Author | First choice | Alternative |
|---|---|---|
| Neon or Carbon | Astra | Narrow Claude review |
| Sol | L2 Astra only under §0.2, plus the §2 infrastructure scan when applicable | Gemini or Claude reviewer, high for L3 |
| Claude | Astra | Gemini reviewer for long documents, infrastructure or depleted Codex quota |

Inline the diff and list changed files, coordinator-verified facts, numbered checkpoints and a word cap. No repository-wide searches. Narrow repeat reviews to prior FAIL items. Defer nonblocking suggestions to the next related task.

Run `firstpass` monthly. Use consistent `-fix1`, `-fix2`, `-review`, `-rereview` and `-challenge` suffixes. Compare the results with `Categories:` in reviews (boundary, test, compat, infra, spec) before changing §9.1.

### 9.4 Quota planning

Account for scheduled calls sharing the same quotas. When Codex is exhausted, use Neon with narrow cross-family Claude review, inline diffs and separate repair counts per task. Run independent long tasks in parallel under §9.2.
<!-- xmodel:end -->

## iOS 版和共享核心

本仓库同时有两个版本：Muse 版（client/、server/、drizzle/，上面的说明照旧适用）
和 iOS 版（apps/mobile/，说明见 apps/mobile/AGENTS.md）。两边共用 packages/core 里的记账规则。
上面的产品铁律对两个版本都适用。另加一条：不做夫妻共享账本或多人同步，不要提议。

### Muse 版受保护文件
做 iOS 版任务时不要修改下面这些文件；确实要改，先停下来问：
- package.json、bun.lock、space.json（Muse 构建配置）
- drizzle/ 下已有的迁移文件（只能新增，不能改旧的）
- server/src/schema.ts、server/src/actions.ts
- client/ 下全部文件
- docs/install-prompt.txt、docs/upgrade-prompt.txt
- 本文件上半部分（Muse 构建说明和产品铁律）
例外：P0 阶段允许把 server/src/constants.ts 和 client/src/lib.ts 里的纯函数
改成从 packages/core 重新导出，函数名和行为必须不变，并有快照测试证明。

### packages/core 规则
- 只放纯 TypeScript：不依赖 React、数据库、Muse SDK 或 Expo。
- 任何改动必须同时通过：packages/core 测试、根目录 bun run typecheck、apps/mobile 测试。
- 改统计口径（什么算收入、支出、退款、转账）必须附对账测试，PR 里写明对 Muse 版的影响。
- 不要把根目录改成 workspaces：根目录依赖一个只在 Muse 服务器上存在的本地包，
  改了会让 Mac 上的 bun install 失败。
