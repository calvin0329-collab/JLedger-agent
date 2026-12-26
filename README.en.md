# JLedger

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![React](https://img.shields.io/badge/React-19-61dafb.svg)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6.svg)](https://www.typescriptlang.org)

**The AI can only submit. Nothing enters your ledger without your approval.**

JLedger is an AI household ledger: tell it what you spent, snap a receipt, or forward an invoice. The AI classifies everything and files each entry into a review inbox. You only approve. Pending entries never count in any statistic until you approve them, so the ledger never quietly goes wrong behind your back.

![Approving a payment: statement due drops from $500 to $300, this month's spending unchanged](docs/assets/demo-approve-payment.gif)

## Two ways to run it

| | How |
|---|---|
| With Muse | Send the install prompt in [docs/install-prompt.txt](docs/install-prompt.txt) plus the screenshots to your own Muse to recreate an empty ledger in your account. Existing users upgrade in place with [docs/upgrade-prompt.txt](docs/upgrade-prompt.txt); data is preserved. |
| Without Muse | Self-host and connect other AI agents over MCP — see [docs/standalone.md](docs/standalone.md) (Chinese). Note: `package.json` points `@hatch/space-sdk` at a Muse-internal path, so plain `bun install` fails outside Muse; run the first command in the standalone doc to install the compatibility shim. |

Who it is for: households happy to let an AI do the bookkeeping legwork but not to let it write to the ledger unsupervised; anyone whose spending is fragmented (one grocery receipt mixing food, household goods, and tax) or who juggles several credit cards and club/membership charge accounts. It takes some self-hosting ability — it is not a two-tap consumer app.

## Why it works this way

1. **Approval first.** Every entry lands in the inbox. Glance at the amount and category, tap to approve, or fix/reject it. The MCP server exposes exactly 8 tools and no approve tool; an agent that can run local commands can still bypass it, so run it isolated (standalone doc, section 9).
2. **Line-item reconciliation.** A big grocery receipt is split item by item, tax on its own line, and approval is blocked unless the lines sum to the total to the cent. No line items seen, none invented.
3. **Statement-due tracking.** Charge accounts and credit cards share one model: a charge is an expense the day it happens, paying the statement is a transfer, so nothing is counted twice. The overview shows "spent this month" and "statement due · due date" as separate numbers; net-worth liabilities use the total owed. Payments also wait for your approval. JLedger never pays a bill for you.
4. **Learns your habits.** Corrections to merchants and categories are remembered, so drafts arrive filed the way your ledger is structured. When nothing fits, it proposes a new category for you to confirm on approval.
5. **Open source, self-hosted.** MIT. Your ledger database lives on your own machine; receipt and statement content does pass through your agent's model provider — judge that for yourself.

## Screenshots

Fictional demo data (`bun standalone/demo.ts`, below).

| Overview (statement-due row) | Inbox | Line-item receipt |
|---|---|---|
| ![Overview](docs/assets/01-overview.png) | ![Inbox](docs/assets/02-inbox.png) | ![Receipt](docs/assets/03-receipt-detail.png) |
| Net worth & payables | | |
| ![Net worth](docs/assets/04-networth-payable.png) | | |

Five tabs: Overview / Inbox / Flow / Budget / Net Worth, plus category drill-down. UI spec: [docs/design-spec.md](docs/design-spec.md) (v1.0, Chinese).

## Try the demo data first

```bash
bun add @hatch/space-sdk@file:./standalone/sdk @modelcontextprotocol/sdk bun-plugin-tailwind
bun run build:client
bun standalone/demo.ts            # writes data/demo.db, all fictional
JLEDGER_DB=data/demo.db bun standalone/server.ts
```

Open http://127.0.0.1:8787 : Maple Club's last statement is $800, this month's charges $320, $300 already paid — $500 due, $820 total owed. A further $200 payment waits in the inbox; approving it drops the amount due to $300 while this month's spending does not move. The demo command refuses to write into a database that already holds a ledger. For real use, start without `JLEDGER_DB`: the ledger starts empty, with no sample data.

## Features

- Three layers: category → subcategory → line items (tax separate; lines must reconcile before approval)
- Smart classification, proposed new categories, and learning from corrections
- Inbox approval flow: pending counts nowhere, approval is undoable, swipe to approve
- Overview with "how much can I still spend per day" and statement due dates
- Budget caps, net-worth accounts and snapshots, category management (rename/merge/delete with history migration)
- Housekeeping proposals: merge idle subcategories, create categories for repeated uncategorized spending, flag possibly misfiled history

## Layout

- `client/` — React + TypeScript frontend
- `server/` — actions and data model (amounts are integer cents)
- `drizzle/` — database migrations
- `standalone/` — non-Muse self-hosting shim, MCP server (8 tools), demo data generator
- `docs/install-prompt.txt` / `docs/upgrade-prompt.txt` — Muse install and upgrade prompts

## Data and privacy

This repository contains code only — no real financial data. A fresh deployment starts from an empty ledger; budgets and accounts are yours to fill in. Demo data only ever goes into its own `data/demo.db`.

## Stack

React 19 + TypeScript + Tailwind CSS 4; server actions + Drizzle ORM + SQLite; integer cents throughout. Runs on the Muse Space runtime, or self-hosted via `standalone/`.

## License

MIT — see [LICENSE](LICENSE).
