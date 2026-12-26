// Audit P0 regression tests (fictional numbers only).
// Run: bun test standalone/audit-p0.test.ts
//
// P0-01 batch approval is limited to the confirmed {id, version}
// batch; P0-02 transfer validation is unified; P1-07 the demo
// generator only writes a brand-new file.

import { describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { callAction, openLedger, type Ledger } from "./core";
import { createDemoLedger } from "./demo";

function freshLedger(): Ledger {
  const dir = mkdtempSync(join(tmpdir(), "jledger-audit-"));
  return openLedger(join(dir, "app.db"));
}

type PendingItem = {
  id: number;
  version: string;
  category: string;
  amountCents: number;
};

async function pending(ledger: Ledger): Promise<PendingItem[]> {
  const r = (await callAction(ledger, "listPending", {})) as {
    items: PendingItem[];
  };
  return r.items;
}

async function submit(
  ledger: Ledger,
  args: Record<string, unknown>,
): Promise<number> {
  const r = (await callAction(ledger, "submitForReview", args)) as {
    id: number;
  };
  return r.id;
}

async function monthExpense(ledger: Ledger, month: string): Promise<number> {
  const r = (await callAction(ledger, "getMonthOverview", { month })) as {
    totalExpenseCents: number;
  };
  return r.totalExpenseCents;
}

async function netWorth(ledger: Ledger): Promise<number | null> {
  const r = (await callAction(ledger, "getNetWorth", {})) as {
    netWorthCents: number | null;
  };
  return r.netWorthCents;
}

describe("P0-01 approve-all is limited to the confirmed batch", () => {
  test("row added after confirmation stays pending; empty batch rejected", async () => {
    const ledger = freshLedger();
    const a = await submit(ledger, {
      type: "expense",
      amountCents: 1_200,
      category: "Groceries",
      merchant: "示例超市",
      date: "2027-03-05",
    });
    // Confirmation sheet opens: batch fixed from what the user saw.
    const seen = await pending(ledger);
    const batch = seen.map((t) => ({ id: t.id, version: t.version }));
    expect(batch).toEqual([{ id: a, version: seen[0]!.version }]);

    const b = await submit(ledger, {
      type: "expense",
      amountCents: 3_500,
      category: "Groceries",
      merchant: "示例超市",
      date: "2027-03-06",
    });

    const r = (await callAction(ledger, "approveAllTransactions", {
      items: batch,
    })) as { approved: number; approvedIds: number[]; skipped: unknown[] };
    expect(r.approved).toBe(1);
    expect(r.approvedIds).toEqual([a]);
    expect(await monthExpense(ledger, "2027-03")).toBe(1_200);
    expect((await pending(ledger)).map((t) => t.id)).toEqual([b]);

    // Old client / empty batch: refused, nothing approved.
    await expect(
      callAction(ledger, "approveAllTransactions", {}),
    ).rejects.toThrow(/refresh/);
    expect(await monthExpense(ledger, "2027-03")).toBe(1_200);
    ledger.sqlite.close();
  });

  test("row edited after confirmation conflicts and stays pending", async () => {
    const ledger = freshLedger();
    const a = await submit(ledger, {
      type: "expense",
      amountCents: 1_200,
      category: "Groceries",
      merchant: "示例超市",
      date: "2027-03-05",
    });
    const batch = (await pending(ledger)).map((t) => ({
      id: t.id,
      version: t.version,
    }));
    await callAction(ledger, "updateTransaction", {
      id: a,
      amountCents: 9_999,
    });
    const r = (await callAction(ledger, "approveAllTransactions", {
      items: batch,
    })) as {
      approved: number;
      skipped: { id: number; reason: string }[];
    };
    expect(r.approved).toBe(0);
    expect(r.skipped).toEqual([
      expect.objectContaining({ id: a, reason: "changed_since_confirm" }),
    ]);
    expect((await pending(ledger)).map((t) => t.id)).toEqual([a]);
    expect(await monthExpense(ledger, "2027-03")).toBe(0);
    ledger.sqlite.close();
  });

  test("replayed single approval cannot reclassify a confirmed row", async () => {
    const ledger = freshLedger();
    const a = await submit(ledger, {
      type: "expense",
      amountCents: 1_200,
      category: "Groceries",
      merchant: "示例超市",
      date: "2027-03-05",
    });
    await callAction(ledger, "approveTransaction", { id: a });
    await expect(
      callAction(ledger, "approveTransaction", {
        id: a,
        category: "Shopping",
      }),
    ).rejects.toThrow(/already approved/);
    const rows = (await callAction(ledger, "listTransactions", {
      month: "2027-03",
    })) as { items: { id: number; category: string }[] };
    expect(rows.items.find((t) => t.id === a)?.category).toBe("Groceries");
    ledger.sqlite.close();
  });
});

describe("P0-02 unified transfer validation", () => {
  async function cashAccount(
    ledger: Ledger,
    name: string,
    openingBalanceCents: number,
  ): Promise<number> {
    const r = (await callAction(ledger, "addAccount", {
      name,
      kind: "cash",
      openingBalanceCents,
    })) as { id: number };
    return r.id;
  }

  test("same-account transfer is rejected at submit; net worth unchanged", async () => {
    const ledger = freshLedger();
    const cash = await cashAccount(ledger, "示例现金", 10_000);
    expect(await netWorth(ledger)).toBe(10_000);
    await expect(
      submit(ledger, {
        type: "transfer",
        amountCents: 1_200,
        category: "Internal Transfer",
        merchant: "示例转账",
        accountId: cash,
        toAccountId: cash,
        date: "2027-03-05",
      }),
    ).rejects.toThrow(/itself/);
    expect(await pending(ledger)).toEqual([]);
    expect(await netWorth(ledger)).toBe(10_000);
    ledger.sqlite.close();
  });

  test("clearing the destination on edit is rejected, row untouched", async () => {
    const ledger = freshLedger();
    const from = await cashAccount(ledger, "示例现金甲", 10_000);
    const to = await cashAccount(ledger, "示例现金乙", 10_000);
    const t = await submit(ledger, {
      type: "transfer",
      amountCents: 1_200,
      category: "Internal Transfer",
      merchant: "示例转账",
      accountId: from,
      toAccountId: to,
      date: "2027-03-05",
    });
    await callAction(ledger, "approveTransaction", { id: t });
    expect(await netWorth(ledger)).toBe(20_000);
    await expect(
      callAction(ledger, "updateTransaction", { id: t, toAccountId: null }),
    ).rejects.toThrow(/destination/);
    await expect(
      callAction(ledger, "updateTransaction", { id: t, toAccountId: from }),
    ).rejects.toThrow(/itself/);
    // Re-attaching the source onto the destination is also refused.
    await expect(
      callAction(ledger, "attachTransactionsToAccount", {
        transactionIds: [t],
        accountId: to,
      }),
    ).rejects.toThrow(/itself/);
    expect(await netWorth(ledger)).toBe(20_000);
    ledger.sqlite.close();
  });

  test("external source (null accountId) still works", async () => {
    const ledger = freshLedger();
    const to = await cashAccount(ledger, "示例现金", 10_000);
    const t = await submit(ledger, {
      type: "transfer",
      amountCents: 1_200,
      category: "Internal Transfer",
      merchant: "示例转账",
      accountId: null,
      toAccountId: to,
      date: "2027-03-05",
    });
    await callAction(ledger, "approveTransaction", { id: t });
    expect(await netWorth(ledger)).toBe(11_200);
    ledger.sqlite.close();
  });
});

describe("P1-07 demo generator only writes a brand-new file", () => {
  test("existing targets of every kind are refused untouched", async () => {
    const dir = mkdtempSync(join(tmpdir(), "jledger-demo-audit-"));

    // 1. Empty existing file.
    const empty = join(dir, "empty.db");
    writeFileSync(empty, "");
    await expect(createDemoLedger(empty)).rejects.toThrow(/refusing/);
    expect(readFileSync(empty).length).toBe(0);

    // 2. Account-only / budget-only ledger, zero transactions:
    //    the audit case — budget must not be overwritten.
    const budgetOnly = join(dir, "budget.db");
    const l1 = openLedger(budgetOnly);
    await callAction(l1, "addAccount", {
      name: "示例现金",
      kind: "cash",
      openingBalanceCents: 10_000,
    });
    await callAction(l1, "setMonthlyBudget", { amountCents: 45_678 });
    l1.sqlite.close();
    const before = readFileSync(budgetOnly);
    await expect(createDemoLedger(budgetOnly)).rejects.toThrow(/refusing/);
    expect(readFileSync(budgetOnly).equals(before)).toBe(true);
    const l2 = openLedger(budgetOnly);
    const overview = (await callAction(l2, "getMonthOverview", {
      month: "2027-03",
    })) as { monthlyBudgetCents: number | null };
    expect(overview.monthlyBudgetCents).toBe(45_678);
    l2.sqlite.close();

    // 3. Old-schema file (not a ledger at all).
    const oldSchema = join(dir, "old.db");
    const raw = new Database(oldSchema, { create: true });
    raw.exec("CREATE TABLE legacy (id INTEGER PRIMARY KEY, note TEXT)");
    raw.exec("INSERT INTO legacy (note) VALUES ('keep me')");
    raw.close();
    const oldBefore = readFileSync(oldSchema);
    await expect(createDemoLedger(oldSchema)).rejects.toThrow(/refusing/);
    expect(readFileSync(oldSchema).equals(oldBefore)).toBe(true);

    // 4. A brand-new path still works, exactly once.
    const fresh = join(dir, "demo.db");
    await createDemoLedger(fresh);
    expect(existsSync(fresh)).toBe(true);
    await expect(createDemoLedger(fresh)).rejects.toThrow(/refusing/);
  });
});
