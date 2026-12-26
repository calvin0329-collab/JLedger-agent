# JLedger Agent

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![React](https://img.shields.io/badge/React-19-61dafb.svg)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6.svg)](https://www.typescriptlang.org)

AI 家庭账本：说一句、拍一张，你点头就入账。

JLedger 住在用户的个人 AI agent（Muse Space）里：对话/小票照片/邮箱发票/银行账单文件进来，AI 智能自动分类、自动新建分类、自动学习家庭习惯，每一笔先进收件箱，用户只需要审批。



## 界面

界面规格唯一真相源：[docs/design-spec.md](docs/design-spec.md)（v1.0）。截图为脱敏演示数据（虚构商户与金额）。

| 总览 | 收件箱 | 分类下钻 |
|---|---|---|
| ![总览](docs/screenshots/01-overview.svg) | ![收件箱](docs/screenshots/02-inbox.svg) | ![分类下钻](docs/screenshots/03-category-drill.svg) |
| 流水 | 预算 | 净值 |
| ![流水](docs/screenshots/04-flow.svg) | ![预算](docs/screenshots/05-budget.svg) | ![净值](docs/screenshots/06-networth.svg) |
## 功能
- 五页 iOS 26 Liquid Glass 界面：总览 / 收件箱 / 流水 / 预算 / 净值 + 分类下钻
- 三层记录：大类 → 小类 → 逐件明细（税费单列，明细对平才放行）
- 智能自动分类 + 自动提议新建小类/大类（放行时一并确认）+ 自动学习（纠正一次记住）
- 收件箱审批流：pending 不计任何统计，放行才入账，可撤回；放行后自动跳下一笔，支持右滑放行
- 手动记一笔：商户优先、即时智能分类建议、更多字段折叠
- 总览显示每天还能花多少；分类名统一纯中文
- 预算上限、净值账户与快照、分类管理（改名/合并/删除，历史自动迁移）
- 赊账和信用卡：消费当天记支出，还款记转账，不会重复算。总览分开显示『本月花了』和『待付账单』。付款也要你放行才生效。JLedger 不会替你付款。
- 分类整理待审批：合并闲置小类、未分类建新类、可能分错的历史笔

## 结构
- `client/` 前端（React + TypeScript）
- `server/` 后端 actions + 数据模型（金额以分存整数）
- `drizzle/` 数据库迁移
- `standalone/` 非 Muse 自托管垫片 + MCP 服务（见 `docs/standalone.md`）
- `docs/install-prompt.txt` 客户安装 Prompt（配 6 张界面图发给自己的 Muse 即可复刻）
- `docs/upgrade-prompt.txt` 老用户升级 Prompt（已有旧版账本时发给自己的 Muse，原地升级、数据全保留）

## 数据与隐私
本仓库只有代码，没有任何真实账目数据。部署后账本从空开始，预算和账户由用户自己填，绝不预置示例数据。

## 技术栈
React 19 + TypeScript + Tailwind CSS 4（前端），server actions + Drizzle ORM + SQLite（后端），金额全程以分存整数。运行在 Muse Space 运行时上。

## 快速开始
- 在 Muse 里用 `docs/install-prompt.txt` 的安装 Prompt + 界面图，即可在自己的账户里复刻一个空账本。
- 已经装过旧版的，用 `docs/upgrade-prompt.txt` 的升级 Prompt 原地升级，现有数据和分类规则全部保留。
- 不用 Muse：自托管 + MCP 接入其他 AI 智能体，见 [docs/standalone.md](docs/standalone.md)。注意 `package.json` 里的 `@hatch/space-sdk` 指向 Muse 内部路径，在 Muse 之外直接 `bun install` 会失败，先按 standalone 文档的第一条命令装兼容垫片。
- 本地开发（Muse 内）：`bun install` 后 `bun run typecheck` 做类型检查；构建与发布走 Muse Space 工具链。

## English
JLedger is an AI household ledger that lives inside your personal AI agent: tell it what you spent, snap a receipt, or forward an invoice — it classifies everything, learns your habits, and files each entry into a review inbox. You only approve. Pending entries never count in any statistic until you approve them.

Charge accounts and credit cards: a charge is recorded as an expense the day it happens, and paying the statement is a transfer, so nothing is counted twice. The overview shows "spent this month" and "statement due" as separate numbers. Payments also wait for your approval to take effect. JLedger never pays a bill for you.

## License
MIT — see [LICENSE](LICENSE).
