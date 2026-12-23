## 设计权威（改界面前必读）
1. docs/design-spec.md 第 1 章「产品拍板约束」（只有项目负责人能改）
2. docs/design-spec.md 第 2–10 章
3. client/src/tokens.css
4. docs/design/archive/ 旧参考图（冲突时一律以上面为准）
需求与 design-spec 冲突时，先停下来问。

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
7. 金额以分存整数，币种随使用者所在国家/地区（部署时先确认，不默认 CAD），两位小数；转账不计收支；示例数据绝不写入真实账本，预算/账户余额绝不编造。
8. 改动走 PR，说明改了什么、怎么验证；涉及统计口径的改动必须附对账验证。
