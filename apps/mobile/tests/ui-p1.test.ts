import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import {
  addAccount,
  addTransaction,
  ensureTaxonomySeeded,
  listFlow,
  runMigrations,
  serializeLedgerJson,
  updateTransaction,
  type LedgerDb,
} from "../src/data";
import { openBunLedgerDb } from "../src/data/bun-db";
import {
  beginImportApply,
  beginImportPick,
  canConfirmImport,
  dismissImportFlow,
  executeConfirmedReplaceImport,
  failImportPick,
  finishImportPick,
  INITIAL_IMPORT_FLOW_STATE,
  isImportFlowBusy,
  prepareImportPreview,
} from "../src/utils/importGuard";
import { initializeOwnedLedger } from "../src/utils/ledgerLifecycle";
import {
  parseDraftLineItems,
  toDraftLineItems,
} from "../src/utils/lineItemDrafts";

const MOBILE_ROOT = path.resolve(import.meta.dir, "..");

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      results.push(...walkFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

function seededLedger() {
  const ledger = openBunLedgerDb(":memory:");
  runMigrations(ledger);
  ensureTaxonomySeeded(ledger);
  return ledger;
}

describe("L3 destructive import guard & flow state machine", () => {
  it("rejects malformed JSON, unsupported schemaVersion, and orphan FKs without touching DB", () => {
    const ledger = seededLedger();
    try {
      const acc = addAccount(ledger, {
        name: "本地现金",
        kind: "cash",
        openingBalanceCents: 10_000,
      });
      addTransaction(ledger, {
        date: "2400-02-15",
        type: "expense",
        category: "Groceries",
        amountCents: 2500,
        accountId: acc.id,
      });
      const before = serializeLedgerJson(ledger, {
        exportedAt: new Date("2400-03-01T00:00:00Z"),
      });

      const badJson = prepareImportPreview("{bad");
      expect(badJson.ok).toBe(false);
      if (!badJson.ok) {
        expect(badJson.errorMessage).toContain("未修改现有账本");
      }

      const parsed = JSON.parse(before);
      const badVersion = prepareImportPreview(
        JSON.stringify({ ...parsed, schemaVersion: 2 }),
      );
      expect(badVersion.ok).toBe(false);

      const orphan = JSON.parse(before);
      orphan.tables.transactions[0].accountId = 9999;
      const badFk = prepareImportPreview(JSON.stringify(orphan));
      expect(badFk.ok).toBe(false);

      expect(() =>
        executeConfirmedReplaceImport(ledger, badFk, true),
      ).toThrow();
      expect(
        serializeLedgerJson(ledger, {
          exportedAt: new Date("2400-03-01T00:00:00Z"),
        }),
      ).toBe(before);
    } finally {
      ledger.close();
    }
  });

  it("clears prior valid backup A when picking B is canceled, fails, or modal dismisses", () => {
    const ledger = seededLedger();
    let backupAJson = "";
    try {
      addAccount(ledger, { name: "备份A", kind: "cash" });
      backupAJson = serializeLedgerJson(ledger, {
        exportedAt: new Date("2400-03-01T00:00:00Z"),
      });
    } finally {
      ledger.close();
    }

    const readyA = finishImportPick({ text: backupAJson });
    expect(readyA.phase).toBe("ready");
    expect(canConfirmImport(readyA)).toBe(true);

    // Starting a new pick immediately clears A and blocks confirmation while picking
    const pickingB = beginImportPick();
    expect(pickingB.phase).toBe("picking");
    expect(pickingB.preview).toBeNull();
    expect(canConfirmImport(pickingB)).toBe(false);
    expect(() => beginImportApply(pickingB)).toThrow();

    // Canceling B keeps preview cleared
    const canceledB = finishImportPick(null);
    expect(canceledB).toEqual(INITIAL_IMPORT_FLOW_STATE);
    expect(canConfirmImport(canceledB)).toBe(false);

    // Failing to read B after A was ready keeps preview cleared
    const failedB = failImportPick(new Error("read permission denied"));
    expect(failedB.phase).toBe("error");
    expect(failedB.preview).toBeNull();
    expect(failedB.errorMessage).toContain("read permission denied");
    expect(canConfirmImport(failedB)).toBe(false);

    // Dismissing Settings after A was ready clears A
    const dismissed = dismissImportFlow();
    expect(dismissed).toEqual(INITIAL_IMPORT_FLOW_STATE);
    expect(canConfirmImport(dismissed)).toBe(false);

    // Reopening Settings while an earlier import mutation is still pending blocks pick & confirm
    expect(isImportFlowBusy(dismissed, true)).toBe(true);
    expect(canConfirmImport(readyA, true)).toBe(false);
    expect(isImportFlowBusy(dismissed, false)).toBe(false);
  });

  it("requires explicit confirmation=true and atomically replaces ledger when confirmed", () => {
    const source = seededLedger();
    const dest = seededLedger();
    try {
      const srcAcc = addAccount(source, {
        name: "备份账户",
        kind: "cash",
        openingBalanceCents: 50_000,
      });
      addTransaction(source, {
        date: "2400-02-20",
        type: "expense",
        category: "Dining",
        amountCents: 1850,
        accountId: srcAcc.id,
        merchant: "蓝栗茶屋",
      });
      const backupJson = serializeLedgerJson(source, {
        exportedAt: new Date("2400-03-01T00:00:00Z"),
      });

      addAccount(dest, {
        name: "旧账户",
        kind: "cash",
        openingBalanceCents: 100,
      });
      const destBefore = serializeLedgerJson(dest, {
        exportedAt: new Date("2400-03-01T00:00:00Z"),
      });

      const preview = prepareImportPreview(backupJson);
      expect(preview.ok).toBe(true);
      if (!preview.ok) return;
      expect(preview.summary).toMatchObject({
        accountsCount: 1,
        transactionsCount: 1,
        attachmentMode: "metadata_only",
      });

      // Declined/unconfirmed import leaves target DB untouched
      expect(() =>
        executeConfirmedReplaceImport(dest, preview, false),
      ).toThrow(/未确认覆盖导入/);
      expect(
        serializeLedgerJson(dest, {
          exportedAt: new Date("2400-03-01T00:00:00Z"),
        }),
      ).toBe(destBefore);

      // Confirmed import replaces target DB atomically
      const result = executeConfirmedReplaceImport(dest, preview, true);
      expect(result.ok).toBe(true);
      expect(result.counts.accounts).toBe(1);
      expect(result.counts.transactions).toBe(1);
      expect(
        serializeLedgerJson(dest, {
          exportedAt: new Date("2400-03-01T00:00:00Z"),
        }),
      ).toBe(backupJson);
    } finally {
      source.close();
      dest.close();
    }
  });
});

describe("SQLite connection ownership lifecycle", () => {
  it("closes opened handle if migration or smoke test fails after open", () => {
    let closedCount = 0;
    const rawHandle = openBunLedgerDb(":memory:");
    const trackedHandle: LedgerDb = {
      ...rawHandle,
      close() {
        closedCount += 1;
        rawHandle.close();
      },
    };

    expect(() =>
      initializeOwnedLedger(() => trackedHandle, {
        smoke: () => {
          throw new Error("simulated smoke failure");
        },
      }),
    ).toThrow(/simulated smoke failure/);
    expect(closedCount).toBe(1);
  });

  it("keeps handle open on success until caller closes it", () => {
    let closedCount = 0;
    const owned = initializeOwnedLedger(() => {
      const h = openBunLedgerDb(":memory:");
      return {
        ...h,
        close() {
          closedCount += 1;
          h.close();
        },
      };
    });
    expect(closedCount).toBe(0);
    owned.close();
    expect(closedCount).toBe(1);
  });
});

describe("Line item metadata round-trip across UI edit drafts", () => {
  it("preserves quantity and unitPriceCents when editing a transaction note", () => {
    const ledger = seededLedger();
    try {
      const { id } = addTransaction(ledger, {
        date: "2400-02-10",
        type: "expense",
        category: "Groceries",
        subcategory: "蔬菜水果",
        amountCents: 1400,
        merchant: "纸鲸菜市场",
        lineItems: [
          {
            name: "富士苹果",
            subcategory: "蔬菜水果",
            quantity: 2.5,
            unitPriceCents: 560,
            amountCents: 1400,
          },
        ],
      });

      const original = listFlow(ledger, { month: "2400-02" }).items[0]!;
      const drafts = toDraftLineItems(original.lineItems);
      const reparsed = parseDraftLineItems(drafts);
      expect(reparsed.ok).toBe(true);
      expect(reparsed.items).toEqual(original.lineItems);

      updateTransaction(ledger, {
        id,
        note: "只改备注不丢明细单价",
        lineItems: reparsed.items,
      });

      const updated = listFlow(ledger, { month: "2400-02" }).items[0]!;
      expect(updated.note).toBe("只改备注不丢明细单价");
      expect(updated.lineItems).toEqual([
        {
          name: "富士苹果",
          subcategory: "蔬菜水果",
          quantity: 2.5,
          unitPriceCents: 560,
          amountCents: 1400,
        },
      ]);
    } finally {
      ledger.close();
    }
  });
});

describe("P1 UI product invariants", () => {
  it("forbids backend jargon and keeps overview core integration intact", () => {
    const uiFiles = [
      ...walkFiles(path.join(MOBILE_ROOT, "app")),
      ...walkFiles(path.join(MOBILE_ROOT, "src", "components")),
    ];
    for (const file of uiFiles) {
      const content = readFileSync(file, "utf8");
      expect(content).not.toMatch(/按明细细分/);
      expect(content).not.toMatch(/另\s*\d+\s*件|另\s*\{[^}]*\}\s*件/);
    }

    const overview = readFileSync(
      path.join(MOBILE_ROOT, "app", "(tabs)", "overview.tsx"),
      "utf8",
    );
    expect(overview).toContain("getEmptyMonthlySpend");
    expect(overview).not.toMatch(/\$\d/);
  });
});
