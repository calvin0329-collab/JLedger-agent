You are gemini:neon (gemini-4-neon-medium/medium), the independent cross-family reviewer for task p0-seed, review 1. You are READ-ONLY: do not modify files or run shell commands, Git or tests.

Spec: P0 inline below. Changed files: scripts/seed-fake.ts and scripts/seed-fake.test.ts.

Scope: P0 generator of three consecutive fictional months for development only, JSON to stdout, no persistence or app integration. Synthetic identifiers do not imply database import. Use only this prompt. No tools.
- Review 1: the full change for this task.
- Review 2+: ONLY the FAIL items from the previous review and the lines changed to fix them. Do not raise new minor issues outside that scope.

## Coordinator already verified (do not redo)
3 tests passed, 97 assertions, all 9 category pairs validated against original Muse. CLI prints JSON. The missing module failed before implementation.

## Diff
diff --git a/scripts/seed-fake.ts b/scripts/seed-fake.ts
new file mode 100644
index 0000000..3d5e33a
--- /dev/null
+++ b/scripts/seed-fake.ts
@@ -0,0 +1,73 @@
+/** P0 fixture with synthetic IDs and amounts in integer CAD cents. */
+export function generateFakeSeed() {
+  const spending = "fake-account-spending";
+  const savings = "fake-account-savings";
+
+  return {
+    currency: "CAD",
+    accounts: [
+      { id: spending, name: "虚构日用账户", kind: "cash" },
+      { id: savings, name: "虚构储蓄账户", kind: "cash" },
+    ],
+    transactions: [
+      {
+        id: "fake-tx-dec-salary", date: "2399-12-01",
+        type: "income", status: "confirmed", amountCents: 250_000,
+        merchant: "雾铃纸鸢工坊", category: "Salary", subcategory: "工资",
+        accountId: spending, toAccountId: null,
+      },
+      {
+        id: "fake-tx-dec-groceries", date: "2399-12-06",
+        type: "expense", status: "confirmed", amountCents: 12_345,
+        merchant: "云柚七号菜铺", category: "Groceries", subcategory: "蔬菜水果",
+        accountId: spending, toAccountId: null,
+      },
+      {
+        id: "fake-tx-dec-pending", date: "2399-12-31",
+        type: "expense", status: "pending", amountCents: 6_789,
+        merchant: "铜蛙月饼铺", category: "Dining", subcategory: "小吃甜点",
+        accountId: spending, toAccountId: null,
+      },
+      {
+        id: "fake-tx-jan-salary", date: "2400-01-01",
+        type: "income", status: "confirmed", amountCents: 251_000,
+        merchant: "雾铃纸鸢工坊", category: "Salary", subcategory: "工资",
+        accountId: spending, toAccountId: null,
+      },
+      {
+        id: "fake-tx-jan-refund", date: "2400-01-03",
+        type: "expense", status: "confirmed", amountCents: -2_345,
+        merchant: "云柚七号菜铺", category: "Groceries", subcategory: "蔬菜水果",
+        accountId: spending, toAccountId: null,
+      },
+      {
+        id: "fake-tx-jan-transfer", date: "2400-01-07",
+        type: "transfer", status: "confirmed", amountCents: 40_000,
+        merchant: "星瓷存钱所", category: "Internal Transfer", subcategory: "",
+        accountId: spending, toAccountId: savings,
+      },
+      {
+        id: "fake-tx-jan-groceries", date: "2400-01-15",
+        type: "expense", status: "confirmed", amountCents: 8_050,
+        merchant: "云柚七号菜铺", category: "Groceries", subcategory: "蔬菜水果",
+        accountId: spending, toAccountId: null,
+      },
+      {
+        id: "fake-tx-feb-salary", date: "2400-02-01",
+        type: "income", status: "confirmed", amountCents: 252_000,
+        merchant: "雾铃纸鸢工坊", category: "Salary", subcategory: "工资",
+        accountId: spending, toAccountId: null,
+      },
+      {
+        id: "fake-tx-feb-dining", date: "2400-02-29",
+        type: "expense", status: "confirmed", amountCents: 5_678,
+        merchant: "蓝栗纸舟食堂", category: "Dining", subcategory: "正餐",
+        accountId: spending, toAccountId: null,
+      },
+    ],
+  } as const;
+}
+
+if (import.meta.main) {
+  console.log(JSON.stringify(generateFakeSeed(), null, 2));
+}
diff --git a/scripts/seed-fake.test.ts b/scripts/seed-fake.test.ts
new file mode 100644
index 0000000..817e81b
--- /dev/null
+++ b/scripts/seed-fake.test.ts
@@ -0,0 +1,81 @@
+import { expect, test } from "bun:test";
+import { generateFakeSeed } from "./seed-fake";
+
+test("generates the same CAD fixture for exactly three months across year-end", () => {
+  const seed = generateFakeSeed();
+  expect(generateFakeSeed()).toEqual(seed);
+  expect(seed.currency).toBe("CAD");
+  expect([...new Set(seed.transactions.map(({ date }) => date.slice(0, 7)))]).toEqual([
+    "2399-12",
+    "2400-01",
+    "2400-02",
+  ]);
+});
+
+test("reconciles confirmed income and net expenses by month", () => {
+  const totals: Record<string, { incomeCents: number; expenseCents: number }> = {};
+  for (const row of generateFakeSeed().transactions) {
+    if (row.status !== "confirmed" || row.type === "transfer") continue;
+    const month = row.date.slice(0, 7);
+    const total = (totals[month] ??= { incomeCents: 0, expenseCents: 0 });
+    if (row.type === "income") total.incomeCents += row.amountCents;
+    else total.expenseCents += row.amountCents;
+  }
+  expect(totals).toEqual({
+    "2399-12": { incomeCents: 250000, expenseCents: 12345 },
+    "2400-01": { incomeCents: 251000, expenseCents: 5705 },
+    "2400-02": { incomeCents: 252000, expenseCents: 5678 },
+  });
+});
+
+test("uses unique synthetic IDs, valid dates and categories, and linked accounts", () => {
+  const { accounts, transactions } = generateFakeSeed();
+  const accountIds = new Set<string>(accounts.map(({ id }) => id));
+  const transactionIds = new Set(transactions.map(({ id }) => id));
+  expect(accounts).toHaveLength(2);
+  expect(accountIds.size).toBe(2);
+  expect(transactions).toHaveLength(9);
+  expect(transactionIds.size).toBe(9);
+  for (const id of [...accountIds, ...transactionIds]) expect(id).toMatch(/^fake-/);
+  expect(transactions.filter(({ status }) => status === "pending")).toHaveLength(1);
+  expect(transactions.filter(({ status }) => status === "confirmed")).toHaveLength(8);
+  expect(transactions.filter(({ type }) => type === "income")).toHaveLength(3);
+  expect(transactions.filter(({ type }) => type === "expense")).toHaveLength(5);
+  expect(transactions.filter(({ type }) => type === "transfer")).toHaveLength(1);
+
+  const categories = {
+    income: ["Salary/工资"],
+    expense: ["Groceries/蔬菜水果", "Dining/正餐", "Dining/小吃甜点"],
+    transfer: ["Internal Transfer/"],
+  };
+  for (const row of transactions) {
+    expect(new Date(row.date).toISOString().slice(0, 10)).toBe(row.date);
+    expect(row.merchant).toMatch(/\p{Script=Han}/u);
+    expect(Number.isSafeInteger(row.amountCents)).toBe(true);
+    expect(row.amountCents).not.toBe(0);
+    expect(accountIds.has(row.accountId)).toBe(true);
+    expect(categories[row.type]).toContain(`${row.category}/${row.subcategory}`);
+    if (row.type === "transfer") {
+      expect(row.status).toBe("confirmed");
+      expect(row.amountCents).toBeGreaterThan(0);
+      expect(row.toAccountId).not.toBeNull();
+      expect(accountIds.has(row.toAccountId ?? "")).toBe(true);
+      expect(row.toAccountId).not.toBe(row.accountId);
+    } else {
+      expect(row.toAccountId).toBeNull();
+      if (row.type === "income") expect(row.amountCents).toBeGreaterThan(0);
+    }
+  }
+
+  const refunds = transactions.filter(({ amountCents }) => amountCents < 0);
+  expect(refunds).toHaveLength(1);
+  for (const refund of refunds) {
+    expect(refund).toMatchObject({ type: "expense", status: "confirmed", amountCents: -2345 });
+    expect(transactions.some((row) =>
+      row.type === "expense" && row.status === "confirmed" &&
+      row.amountCents > -refund.amountCents && row.date < refund.date &&
+      row.accountId === refund.accountId && row.merchant === refund.merchant &&
+      row.category === refund.category && row.subcategory === refund.subcategory
+    )).toBe(true);
+  }
+});
(Read the files above for context if needed; do not search the whole repository.)

## Checkpoints
1. No runtime writes or real data. 2. Integer cents, signed refunds, valid fixture and pending/transfer exclusion. 3. Meaningful totals tests.

## Reply (English, ≤ 150 words), EXACTLY this format (pasted into .agents/REVIEWS.md)

## p0-seed - review 1 - gemini:neon (gemini-4-neon-medium/medium) - <date>
VERDICT: PASS | FAIL | BLOCKED
| # | Severity (critical/major/minor) | File:line | Defect | Fix |
|---|---|---|---|---|
Categories: <comma list from boundary, test, compat, infra, spec>

PASS = no critical/major defect (minor-only may PASS with notes). Real defects only, no style nits. BLOCKED = missing evidence or an external dependency; say what is missing.
