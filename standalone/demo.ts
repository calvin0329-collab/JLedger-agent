// Demo ledger generator: fictional data only, in its own database
// file. Refuses to write into a database that already holds a ledger.
//
//   bun standalone/demo.ts [path]     (default: data/demo.db)
//
// Then run the web UI against it:
//   JLEDGER_DB=data/demo.db bun standalone/server.ts
//
// Scenario: Maple Club statement $800, this month's charges $320,
// paid $300 -> due $500, total owed $820. A further $200 payment
// waits in the inbox; approving it makes due $300, total owed $620,
// and this month's spending does not move.

import { closeSync, mkdirSync, openSync, unlinkSync } from "node:fs";
import { dirname } from "node:path";
import { join } from "node:path";
import { callAction, openLedger, type Ledger } from "./core";

function iso(d: Date): string {
  return d.toISOString().slice(0, 10);
}
function shift(base: Date, days: number): string {
  const d = new Date(base);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
}
function dayOfMonth(base: Date, day: number): string {
  const d = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), day));
  return iso(d > base ? base : d);
}

async function act<T>(ledger: Ledger, name: string, args: unknown): Promise<T> {
  return (await callAction(ledger, name, args)) as T;
}

export async function createDemoLedger(dbPath: string): Promise<void> {
  // Exclusive-create only: an existing file — empty, budget-only,
  // account-only, old schema, or a real ledger — is refused before
  // anything opens or migrates it. The wx flag makes the check and
  // the creation one step, so two concurrent runs cannot both win.
  mkdirSync(dirname(dbPath), { recursive: true });
  let fd: number;
  try {
    fd = openSync(dbPath, "wx");
  } catch {
    throw new Error(
      `refusing to write demo data into ${dbPath}: the file already exists. ` +
        `Pick a new path, e.g. bun standalone/demo.ts data/demo.db`,
    );
  }
  closeSync(fd);
  try {
    await writeDemoLedger(dbPath);
  } catch (err) {
    // Clean up only the file this run created (plus its WAL sidecars).
    for (const suffix of ["", "-wal", "-shm", "-journal"]) {
      try {
        unlinkSync(dbPath + suffix);
      } catch {}
    }
    throw err;
  }
}

async function writeDemoLedger(dbPath: string): Promise<void> {
  const ledger = openLedger(dbPath);
  const today = new Date();
  const statementDate = iso(
    new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0)),
  );
  const dueDate = shift(today, 9);

  const bank = (
    await act<{ id: number }>(ledger, "addAccount", {
      name: "示例银行",
      kind: "cash",
      openingBalanceCents: 500_000,
      openingDate: statementDate,
    })
  ).id;
  const club = (
    await act<{ id: number }>(ledger, "addAccount", {
      name: "Maple Club",
      kind: "liability",
      openingBalanceCents: 80_000,
      openingDate: statementDate,
    })
  ).id;
  await act(ledger, "recordStatement", {
    accountId: club,
    statementDate,
    dueDate,
    balanceCents: 80_000,
  });

  const approve = async (args: Record<string, unknown>) => {
    const r = await act<{ id: number }>(ledger, "submitForReview", args);
    await act(ledger, "approveTransaction", { id: r.id });
    return r.id;
  };

  // Income, so the overview reads like a household month.
  await approve({
    type: "income",
    amountCents: 650_000,
    category: "Salary",
    subcategory: "工资",
    merchant: "示例雇主",
    accountId: bank,
    date: dayOfMonth(today, 1),
  });

  // This month's club charges: an expense the day they happen.
  await approve({
    type: "expense",
    amountCents: 32_000,
    category: "Entertainment",
    subcategory: "俱乐部会费",
    merchant: "Maple Club",
    note: "月会费与活动",
    accountId: club,
    date: dayOfMonth(today, 6),
  });

  // Paid $300 toward the statement: a transfer, not spending.
  await approve({
    type: "transfer",
    amountCents: 30_000,
    category: "Internal Transfer",
    merchant: "Maple Club",
    note: "还上期账单",
    accountId: bank,
    toAccountId: club,
    date: dayOfMonth(today, 15),
  });

  // Line-item grocery receipt, confirmed: every line classified,
  // tax on its own line, lines sum to the total.
  await approve({
    type: "expense",
    amountCents: 8_645,
    category: "Groceries",
    merchant: "Green Grocer",
    date: dayOfMonth(today, 18),
    lineItems: [
      { name: "Milk 牛奶", amountCents: 549, subcategory: "乳制品" },
      { name: "Eggs 鸡蛋", amountCents: 429, subcategory: "乳制品" },
      { name: "Chicken breast 鸡胸肉", amountCents: 1_899, subcategory: "肉类" },
      { name: "Broccoli 西兰花", amountCents: 349, subcategory: "蔬菜水果" },
      { name: "Apples 苹果", amountCents: 699, subcategory: "蔬菜水果" },
      { name: "Rice 大米", amountCents: 1_299, subcategory: "主食粮油" },
      { name: "Paper towels 纸巾", amountCents: 2_499, subcategory: "其他食材" },
      { name: "HST", amountCents: 922, subcategory: "税费" },
    ],
  });

  // Learning example: correct Green Grocer once, the rule sticks.
  const learn = await act<{ id: number }>(ledger, "submitForReview", {
    type: "expense",
    amountCents: 3_260,
    category: "Uncategorized",
    merchant: "Green Grocer",
    date: dayOfMonth(today, 20),
  });
  await act(ledger, "updateTransaction", {
    id: learn.id,
    category: "Groceries",
  });
  await act(ledger, "approveTransaction", { id: learn.id });

  // Inbox: entries waiting for approval count nowhere yet.
  await act(ledger, "submitForReview", {
    type: "expense",
    amountCents: 14_280,
    category: "Groceries",
    merchant: "North Market",
    note: "周末采购",
    date: iso(today),
    lineItems: [
      { name: "Salmon 三文鱼", amountCents: 6_899, subcategory: "肉类" },
      { name: "Vegetables 蔬菜", amountCents: 3_450, subcategory: "蔬菜水果" },
      { name: "Coffee beans 咖啡豆", amountCents: 2_299, subcategory: "调料干货" },
      { name: "HST", amountCents: 1_632, subcategory: "税费" },
    ],
  });
  await act(ledger, "submitForReview", {
    type: "expense",
    amountCents: 4_850,
    category: "Dining",
    subcategory: "午餐",
    merchant: "示例面馆",
    date: iso(today),
  });
  // The $200 payment the demo GIF approves: due $500 -> $300.
  await act(ledger, "submitForReview", {
    type: "transfer",
    amountCents: 20_000,
    category: "Internal Transfer",
    merchant: "Maple Club",
    note: "还上期账单",
    accountId: bank,
    toAccountId: club,
    date: iso(today),
  });

  await act(ledger, "setMonthlyBudget", { amountCents: 300_000 });
  ledger.sqlite.close();
}

if (import.meta.main) {
  const dbPath =
    process.argv[2] ?? join(import.meta.dir, "..", "data", "demo.db");
  createDemoLedger(dbPath)
    .then(() => {
      console.log(`Demo ledger written to ${dbPath} (fictional data only).`);
      console.log(
        `Run it:  JLEDGER_DB=${dbPath} bun standalone/server.ts`,
      );
    })
    .catch((err: Error) => {
      console.error(err.message);
      process.exit(1);
    });
}
