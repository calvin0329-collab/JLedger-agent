// Payable-model acceptance tests (fictional numbers only).
// Run: bun test standalone/payable.test.ts
//
// Scenario: last statement $800, this month's charges $320, paid
// $300 -> due $500, total owed $820, this month's spending $320.
// Pay another $200 -> due $300, total owed $620, spending unchanged.

import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { callAction, openLedger, submitWithExternalId, type Ledger } from "./core";

function freshLedger(): Ledger {
  const dir = mkdtempSync(join(tmpdir(), "jledger-test-"));
  return openLedger(join(dir, "app.db"));
}

type Payables = {
  accounts: {
    id: number;
    name: string;
    balanceCents: number;
    dueCents: number;
    dueDate: string | null;
    overdue: boolean;
  }[];
};

async function payables(ledger: Ledger): Promise<Payables> {
  return (await callAction(ledger, "getAccountPayables", {})) as Payables;
}

function account(p: Payables, id: number) {
  const found = p.accounts.find((a) => a.id === id);
  if (!found) throw new Error(`account ${id} missing`);
  return found;
}

async function addAccount(
  ledger: Ledger,
  args: Record<string, unknown>,
): Promise<number> {
  const r = (await callAction(ledger, "addAccount", args)) as { id: number };
  return r.id;
}

async function submitAndApprove(
  ledger: Ledger,
  args: Record<string, unknown>,
): Promise<number> {
  const r = (await callAction(ledger, "submitForReview", args)) as {
    id: number;
  };
  await callAction(ledger, "approveTransaction", { id: r.id });
  return r.id;
}

describe("payable model", () => {
  test("statement, charges, payments: due / total owed / spending stay separate", async () => {
    const ledger = freshLedger();
    const bank = await addAccount(ledger, {
      name: "示例银行",
      kind: "cash",
      openingBalanceCents: 500_000,
      openingDate: "2027-01-31",
    });
    const club = await addAccount(ledger, {
      name: "示例俱乐部",
      kind: "liability",
      openingBalanceCents: 80_000,
      openingDate: "2027-01-31",
    });
    await callAction(ledger, "recordStatement", {
      accountId: club,
      statementDate: "2027-01-31",
      dueDate: "2027-02-28",
      balanceCents: 80_000,
    });

    // This month's charge: an expense the day it happens.
    await callAction(ledger, "addTransaction", {
      type: "expense",
      amountCents: 32_000,
      category: "Entertainment",
      merchant: "示例俱乐部",
      accountId: club,
      date: "2027-02-10",
    });

    // A pending payment counts nowhere.
    const pending = (await callAction(ledger, "submitForReview", {
      type: "transfer",
      amountCents: 30_000,
      category: "Internal Transfer",
      merchant: "示例俱乐部",
      accountId: bank,
      toAccountId: club,
      date: "2027-02-15",
    })) as { id: number };
    let p = await payables(ledger);
    expect(account(p, club).dueCents).toBe(80_000);
    expect(account(p, club).balanceCents).toBe(112_000);

    // Approve it: due $500, total owed $820, February spending $320.
    await callAction(ledger, "approveTransaction", { id: pending.id });
    p = await payables(ledger);
    expect(account(p, club).dueCents).toBe(50_000);
    expect(account(p, club).balanceCents).toBe(82_000);
    expect(account(p, club).overdue).toBe(false);
    let overview = (await callAction(ledger, "getMonthOverview", {
      month: "2027-02",
    })) as { totalExpenseCents: number };
    expect(overview.totalExpenseCents).toBe(32_000);

    // Pay another $200: due $300, total owed $620, spending unchanged.
    await submitAndApprove(ledger, {
      type: "transfer",
      amountCents: 20_000,
      category: "Internal Transfer",
      merchant: "示例俱乐部",
      accountId: bank,
      toAccountId: club,
      date: "2027-02-20",
    });
    p = await payables(ledger);
    expect(account(p, club).dueCents).toBe(30_000);
    expect(account(p, club).balanceCents).toBe(62_000);
    overview = (await callAction(ledger, "getMonthOverview", {
      month: "2027-02",
    })) as { totalExpenseCents: number };
    expect(overview.totalExpenseCents).toBe(32_000);

    // A bounced payment reopens the amount due.
    await submitAndApprove(ledger, {
      type: "transfer",
      amountCents: 5_000,
      category: "Internal Transfer",
      merchant: "示例俱乐部",
      accountId: club,
      toAccountId: bank,
      date: "2027-02-21",
    });
    p = await payables(ledger);
    expect(account(p, club).dueCents).toBe(35_000);
    expect(account(p, club).balanceCents).toBe(67_000);
  });

  test("approving a payment does not poison the merchant's next purchase", async () => {
    const ledger = freshLedger();
    const bank = await addAccount(ledger, {
      name: "示例银行",
      kind: "cash",
      openingBalanceCents: 100_000,
    });
    const club = await addAccount(ledger, {
      name: "示例俱乐部",
      kind: "liability",
      openingBalanceCents: 10_000,
      openingDate: "2027-01-31",
    });
    await submitAndApprove(ledger, {
      type: "transfer",
      amountCents: 10_000,
      category: "Internal Transfer",
      merchant: "示例俱乐部",
      accountId: bank,
      toAccountId: club,
      date: "2027-02-01",
    });
    // Even a pre-existing poisoned rule (merchant -> transfer) must
    // not make an uncategorized purchase get rejected.
    ledger.sqlite.exec(
      `INSERT INTO classification_rules (kind, pattern, category, subcategory, source, created_at)
       VALUES ('merchant', '示例俱乐部', 'Internal Transfer', '', 'approval', 0)`,
    );
    const r = (await callAction(ledger, "submitForReview", {
      type: "expense",
      amountCents: 1_000,
      category: "Uncategorized",
      merchant: "示例俱乐部",
      accountId: club,
      date: "2027-02-02",
    })) as { id: number };
    expect(r.id).toBeGreaterThan(0);
  });

  test("transfers naming a nonexistent account are rejected everywhere", async () => {
    const ledger = freshLedger();
    const bank = await addAccount(ledger, {
      name: "示例银行",
      kind: "cash",
      openingBalanceCents: 100_000,
    });
    const bad = {
      type: "transfer",
      amountCents: 1_000,
      category: "Internal Transfer",
      merchant: "示例俱乐部",
      accountId: bank,
      toAccountId: 99999,
      date: "2027-02-01",
    };
    await expect(callAction(ledger, "submitForReview", bad)).rejects.toThrow(
      /does not exist/,
    );
    await expect(callAction(ledger, "addTransaction", bad)).rejects.toThrow(
      /does not exist/,
    );
    // A pending row that already names a nonexistent account (legacy
    // data) cannot be approved; it stays in the inbox.
    const inserted = ledger.sqlite
      .query(
        `INSERT INTO transactions (type, amount_cents, category, merchant, account_id, to_account_id, date, status, created_at)
         VALUES ('transfer', 1000, 'Internal Transfer', '示例俱乐部', ?, 99999, '2027-02-01', 'pending', 0)
         RETURNING id`,
      )
      .get(bank) as { id: number };
    await expect(
      callAction(ledger, "approveTransaction", { id: inserted.id }),
    ).rejects.toThrow(/does not exist/);
    const row = ledger.sqlite
      .query("SELECT status FROM transactions WHERE id = ?")
      .get(inserted.id) as { status: string };
    expect(row.status).toBe("pending");
  });

  test("overdue statement is flagged; minimum due caps the amount due", async () => {
    const ledger = freshLedger();
    const card = await addAccount(ledger, {
      name: "示例信用卡",
      kind: "credit_card",
      openingBalanceCents: 80_000,
      openingDate: "2020-01-31",
    });
    await callAction(ledger, "recordStatement", {
      accountId: card,
      statementDate: "2020-01-31",
      dueDate: "2020-02-28",
      balanceCents: 80_000,
      minimumDueCents: 2_500,
    });
    const p = await payables(ledger);
    expect(account(p, card).dueCents).toBe(2_500);
    expect(account(p, card).overdue).toBe(true);
  });

  test("postedDate moves the balance, date moves the statistics", async () => {
    const ledger = freshLedger();
    const club = await addAccount(ledger, {
      name: "示例俱乐部",
      kind: "liability",
      openingBalanceCents: 80_000,
      openingDate: "2027-01-31",
    });
    // Happened in January, posted in February (after the opening
    // date): counts toward total owed, stays in January's spending.
    await callAction(ledger, "addTransaction", {
      type: "expense",
      amountCents: 1_000,
      category: "Entertainment",
      merchant: "示例俱乐部",
      accountId: club,
      date: "2027-01-30",
      postedDate: "2027-02-02",
    });
    const p = await payables(ledger);
    expect(account(p, club).balanceCents).toBe(81_000);
    const jan = (await callAction(ledger, "getMonthOverview", {
      month: "2027-01",
    })) as { totalExpenseCents: number };
    expect(jan.totalExpenseCents).toBe(1_000);
  });

  test("no asset account: net worth is null and no snapshot is written", async () => {
    const ledger = freshLedger();
    await addAccount(ledger, {
      name: "示例俱乐部",
      kind: "liability",
      openingBalanceCents: 80_000,
      openingDate: "2027-01-31",
    });
    const nw = (await callAction(ledger, "getNetWorth", {})) as {
      netWorthCents: number | null;
      liabilityCents: number;
    };
    expect(nw.netWorthCents).toBeNull();
    expect(nw.liabilityCents).toBe(80_000);
    const snap = (await callAction(ledger, "recordNetWorthSnapshot", {})) as {
      netWorthCents: number | null;
    };
    expect(snap.netWorthCents).toBeNull();
    const history = (await callAction(ledger, "getNetWorthHistory", {})) as {
      snapshots: unknown[];
    };
    expect(history.snapshots).toHaveLength(0);
  });

  test("agent submission dedupe still files exactly once", async () => {
    const ledger = freshLedger();
    const args = {
      type: "expense",
      amountCents: 1_234,
      category: "Uncategorized",
      merchant: "示例小店",
      date: "2027-02-01",
    };
    const first = await submitWithExternalId(ledger, "receipt-1", args);
    const second = await submitWithExternalId(ledger, "receipt-1", args);
    expect(first.duplicate).toBe(false);
    expect(second.duplicate).toBe(true);
    expect(second.id).toBe(first.id);
  });
});

describe("upgrade from a pre-payable database", () => {
  test("net worth is unchanged to the cent after migration", async () => {
    const dir = mkdtempSync(join(tmpdir(), "jledger-old-"));
    const dbPath = join(dir, "app.db");
    const sqlite = new Database(dbPath, { create: true });
    // Apply only the migrations that existed before payable tracking.
    for (const file of [
      "0001_initial.sql",
      "0002_ledger_tables.sql",
      "0003_add_subcategory_and_line_items.sql",
      "0004_net_worth_snapshots.sql",
      "0005_dynamic_categories_rules_proposals.sql",
    ]) {
      const sql = readFileSync(
        join(import.meta.dir, "..", "drizzle", file),
        "utf8",
      );
      for (const stmt of sql.split("--> statement-breakpoint")) {
        if (stmt.trim()) sqlite.exec(stmt);
      }
    }
    sqlite.exec(
      `CREATE TABLE __drizzle_migrations (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         hash TEXT NOT NULL,
         created_at INTEGER
       );
       INSERT INTO __drizzle_migrations (hash, created_at)
       VALUES ('pre-payable', 1797051404043);`,
    );
    sqlite.exec(
      `INSERT INTO accounts (id, name, kind, opening_balance_cents, archived, created_at) VALUES
         (1, '示例银行', 'cash', 500000, 0, 0),
         (2, '示例俱乐部', 'liability', 80000, 0, 0);
       INSERT INTO transactions
         (type, amount_cents, category, merchant, account_id, to_account_id, date, status, created_at) VALUES
         ('income', 100000, 'Salary', '示例雇主', 1, NULL, '2027-01-05', 'confirmed', 0),
         ('expense', 20000, 'Groceries', '示例超市', 1, NULL, '2027-01-06', 'confirmed', 0),
         ('expense', 32000, 'Entertainment', '示例俱乐部', 2, NULL, '2027-01-10', 'confirmed', 0),
         ('transfer', 30000, 'Internal Transfer', '示例俱乐部', 1, 2, '2027-01-15', 'confirmed', 0),
         ('expense', 99900, 'Groceries', '示例超市', 1, NULL, '2027-01-20', 'pending', 0);`,
    );
    // Old formula: cash 500000+100000-20000-30000 = 550000;
    // liability 80000+32000-30000 = 82000; net worth 468000.
    sqlite.close();

    const ledger = openLedger(dbPath);
    const nw = (await callAction(ledger, "getNetWorth", {})) as {
      netWorthCents: number | null;
      cashCents: number;
      liabilityCents: number;
    };
    expect(nw.cashCents).toBe(550_000);
    expect(nw.liabilityCents).toBe(82_000);
    expect(nw.netWorthCents).toBe(468_000);

    // Reopening (migration already applied) is a no-op.
    const again = openLedger(dbPath);
    const nw2 = (await callAction(again, "getNetWorth", {})) as {
      netWorthCents: number | null;
    };
    expect(nw2.netWorthCents).toBe(468_000);
  });
});

describe("MCP surface", () => {
  test("exactly 8 tools, including getAccountPayables, no approve tool", async () => {
    const dir = mkdtempSync(join(tmpdir(), "jledger-mcp-"));
    const proc = Bun.spawn(["bun", join(import.meta.dir, "mcp.ts")], {
      env: { ...process.env, JLEDGER_DB: join(dir, "app.db") },
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
    });
    const send = (msg: unknown) =>
      proc.stdin.write(`${JSON.stringify(msg)}\n`);
    send({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "test", version: "0" },
      },
    });
    send({ jsonrpc: "2.0", method: "notifications/initialized" });
    send({ jsonrpc: "2.0", id: 2, method: "tools/list" });
    proc.stdin.end();
    const out = await new Response(proc.stdout).text();
    await proc.exited;
    const lines = out
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as { id?: number; result?: { tools?: { name: string }[] } });
    const tools = lines.find((l) => l.id === 2)?.result?.tools ?? [];
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual(
      [
        "getAccountPayables",
        "getMonthOverview",
        "getTaxonomy",
        "listPending",
        "listTransactions",
        "searchTransactions",
        "submitForReview",
        "suggestCategory",
      ].sort(),
    );
  });
});
