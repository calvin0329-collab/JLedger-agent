# JLedger · 点头账

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![React](https://img.shields.io/badge/React-19-61dafb.svg)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6.svg)](https://www.typescriptlang.org)

**AI 只能提交，入账要我批准。**

AI 家庭账本：说一句、拍一张小票、转一封发票，AI 整理分类后先交进收件箱，你点头才入账。没放行的不计入任何统计，账本不会背着你变脏。

![放行一笔付款：待付账单从 $500 变 $300，本月支出不变](docs/assets/demo-approve-payment.gif)

## 两种用法

| | 入口 |
|---|---|
| 用 Muse | 把 [docs/install-prompt.txt](docs/install-prompt.txt) 的安装 Prompt + 界面图发给自己的 Muse，在自己账户里复刻一个空账本；老用户用 [docs/upgrade-prompt.txt](docs/upgrade-prompt.txt) 原地升级，数据全保留 |
| 不用 Muse | 自托管 + MCP 接入其他 AI 智能体，见 [docs/standalone.md](docs/standalone.md)。注意 `package.json` 里的 `@hatch/space-sdk` 指向 Muse 内部路径，在 Muse 之外直接 `bun install` 会失败，先按 standalone 文档第一条命令装兼容垫片 |

适合谁：愿意让 AI 干记账的活、但不放心它直接改总账的家庭；账目碎（超市小票混着买菜日用税费）、有多张信用卡和俱乐部/会员月结挂账的人。需要一点自部署动手能力，不是点两下就用的现成 App。

## 为什么这样设计

1. **批准放行**：每一笔先进收件箱，扫一眼金额分类，点一下才入账；不对就改或驳回。MCP 只开放 8 个工具，没有放行工具；能执行本机命令的智能体仍可绕过，需要隔离运行（见 standalone 文档第 9 节）。
2. **逐行对账**：大采购小票逐件拆开分类，税费单列，明细合计对平到分才允许放行；没看到明细绝不编造。
3. **应付账单**：赊账和信用卡同一套逻辑——消费当天记支出，还款记转账，不会重复算。总览分开显示「本月花了」和「待付账单 · 到期日」，净值负债按总欠算。付款也要你放行才生效，JLedger 不会替你付款。
4. **越用越懂**：你纠正过的商户和分类习惯会被记住，下次草稿直接按你的账本结构来；装不下的自动提议新分类，放行时一并确认。
5. **开源自托管**：MIT，自己部署、自己掌控。账本数据库在你自己的机器上；小票和账单内容会经过你所用智能体的模型服务商处理，请自行评估。

## 界面

截图为虚构演示数据（`bun standalone/demo.ts` 生成，见下）。

| 总览（待付账单行） | 收件箱 | 逐行小票 |
|---|---|---|
| ![总览](docs/assets/01-overview.png) | ![收件箱](docs/assets/02-inbox.png) | ![逐行小票](docs/assets/03-receipt-detail.png) |
| 净值与应付 | | |
| ![净值](docs/assets/04-networth-payable.png) | | |

界面规格唯一真相源：[docs/design-spec.md](docs/design-spec.md)（v1.0）。五页：总览 / 收件箱 / 流水 / 预算 / 净值 + 分类下钻。

## 先看演示数据

```bash
bun add @hatch/space-sdk@file:./standalone/sdk @modelcontextprotocol/sdk bun-plugin-tailwind
bun run build:client
bun standalone/demo.ts            # 生成 data/demo.db，全部虚构数据
JLEDGER_DB=data/demo.db bun standalone/server.ts
```

打开 http://127.0.0.1:8787 ：Maple Club 上期账单 $800、本月消费 $320、已付 $300，待付 $500、总欠 $820；收件箱里还有一笔 $200 付款等你放行，放行后待付变 $300、本月支出不变。demo 命令拒绝写入已有账本的数据库，不会碰你的真实数据。正式使用时不带 `JLEDGER_DB` 启动，账本从空开始，不预置任何示例数据。

## 功能

- 三层记录：大类 → 小类 → 逐件明细（税费单列，明细对平才放行）
- 智能自动分类 + 自动提议新建小类/大类 + 自动学习（纠正一次记住）
- 收件箱审批流：pending 不计任何统计，放行才入账，可撤回，支持右滑放行
- 总览显示每天还能花多少、待付账单与到期日
- 预算上限、净值账户与快照、分类管理（改名/合并/删除，历史自动迁移）
- 分类整理待审批：合并闲置小类、未分类建新类、可能分错的历史笔

## 结构

- `client/` 前端（React + TypeScript）
- `server/` 后端 actions + 数据模型（金额以分存整数）
- `drizzle/` 数据库迁移
- `standalone/` 非 Muse 自托管垫片 + MCP 服务（8 个工具）+ demo 数据生成
- `docs/install-prompt.txt` / `docs/upgrade-prompt.txt` Muse 安装与升级 Prompt

## 数据与隐私

本仓库只有代码，没有任何真实账目数据。部署后账本从空开始，预算和账户由用户自己填，绝不预置示例数据（demo 数据只进独立的 `data/demo.db`）。

## 技术栈

React 19 + TypeScript + Tailwind CSS 4（前端），server actions + Drizzle ORM + SQLite（后端），金额全程以分存整数。运行在 Muse Space 运行时上，或用 `standalone/` 自托管。

## English

Full English README: [README.en.md](README.en.md)

## License

MIT — see [LICENSE](LICENSE).
