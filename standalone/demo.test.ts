// Demo ledger tests (fictional numbers only).
// Run: bun test standalone/demo.test.ts

import { describe, expect, test } from "bun:test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { callAction, openLedger } from "./core";
import { createDemoLedger } from "./demo";

type Payables = {
  accounts: {
    name: string;
    balanceCents: number;
    dueCents: number;
    overdue: boolean;
  }[];
};

describe("demo ledger", () => {
  test("payable scenario, inbox, and refusal to overwrite a ledger", async () => {
    const dir = mkdtempSync(join(tmpdir(), "jledger-demo-"));
    const dbPath = join(dir, "demo.db");
    await createDemoLedger(dbPath);

    const ledger = openLedger(dbPath);
    const p = (await callAction(ledger, "getAccountPayables", {})) as Payables;
    const club = p.accounts.find((a) => a.name === "Maple Club");
    expect(club?.dueCents).toBe(50_000);
    expect(club?.balanceCents).toBe(82_000);
    expect(club?.overdue).toBe(false);

    const month = new Date().toISOString().slice(0, 7);
    const before = (await callAction(ledger, "getMonthOverview", {
      month,
    })) as { totalExpenseCents: number };

    const pending = (await callAction(ledger, "listPending", {})) as {
      items: { id: number; type: string; amountCents: number }[];
    };
    expect(pending.items.length).toBe(3);
    const payment = pending.items.find(
      (i) => i.type === "transfer" && i.amountCents === 20_000,
    );
    expect(payment).toBeDefined();

    // Approving the $200 payment: due $300, owed $620, spending same.
    await callAction(ledger, "approveTransaction", { id: payment!.id });
    const p2 = (await callAction(ledger, "getAccountPayables", {})) as Payables;
    const club2 = p2.accounts.find((a) => a.name === "Maple Club");
    expect(club2?.dueCents).toBe(30_000);
    expect(club2?.balanceCents).toBe(62_000);
    const after = (await callAction(ledger, "getMonthOverview", {
      month,
    })) as { totalExpenseCents: number };
    expect(after.totalExpenseCents).toBe(before.totalExpenseCents);
    ledger.sqlite.close();

    await expect(createDemoLedger(dbPath)).rejects.toThrow(/refusing/);
  });
});
