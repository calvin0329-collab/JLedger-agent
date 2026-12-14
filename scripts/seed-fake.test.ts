import { expect, test } from "bun:test";
import { generateFakeSeed } from "./seed-fake";

test("generates the same CAD fixture for exactly three months across year-end", () => {
  const seed = generateFakeSeed();
  expect(generateFakeSeed()).toEqual(seed);
  expect(seed.currency).toBe("CAD");
  expect([...new Set(seed.transactions.map(({ date }) => date.slice(0, 7)))]).toEqual([
    "2399-12",
    "2400-01",
    "2400-02",
  ]);
});

test("reconciles confirmed income and net expenses by month", () => {
  const totals: Record<string, { incomeCents: number; expenseCents: number }> = {};
  for (const row of generateFakeSeed().transactions) {
    if (row.status !== "confirmed" || row.type === "transfer") continue;
    const month = row.date.slice(0, 7);
    const total = (totals[month] ??= { incomeCents: 0, expenseCents: 0 });
    if (row.type === "income") total.incomeCents += row.amountCents;
    else total.expenseCents += row.amountCents;
  }
  expect(totals).toEqual({
    "2399-12": { incomeCents: 250000, expenseCents: 12345 },
    "2400-01": { incomeCents: 251000, expenseCents: 5705 },
    "2400-02": { incomeCents: 252000, expenseCents: 5678 },
  });
});

test("uses unique synthetic IDs, valid dates and categories, and linked accounts", () => {
  const { accounts, transactions } = generateFakeSeed();
  const accountIds = new Set<string>(accounts.map(({ id }) => id));
  const transactionIds = new Set(transactions.map(({ id }) => id));
  expect(accounts).toHaveLength(2);
  expect(accountIds.size).toBe(2);
  expect(transactions).toHaveLength(9);
  expect(transactionIds.size).toBe(9);
  for (const id of [...accountIds, ...transactionIds]) expect(id).toMatch(/^fake-/);
  expect(transactions.filter(({ status }) => status === "pending")).toHaveLength(1);
  expect(transactions.filter(({ status }) => status === "confirmed")).toHaveLength(8);
  expect(transactions.filter(({ type }) => type === "income")).toHaveLength(3);
  expect(transactions.filter(({ type }) => type === "expense")).toHaveLength(5);
  expect(transactions.filter(({ type }) => type === "transfer")).toHaveLength(1);

  const categories = {
    income: ["Salary/工资"],
    expense: ["Groceries/蔬菜水果", "Dining/正餐", "Dining/小吃甜点"],
    transfer: ["Internal Transfer/"],
  };
  for (const row of transactions) {
    expect(new Date(row.date).toISOString().slice(0, 10)).toBe(row.date);
    expect(row.merchant).toMatch(/\p{Script=Han}/u);
    expect(Number.isSafeInteger(row.amountCents)).toBe(true);
    expect(row.amountCents).not.toBe(0);
    expect(accountIds.has(row.accountId)).toBe(true);
    expect(categories[row.type]).toContain(`${row.category}/${row.subcategory}`);
    if (row.type === "transfer") {
      expect(row.status).toBe("confirmed");
      expect(row.amountCents).toBeGreaterThan(0);
      expect(row.toAccountId).not.toBeNull();
      expect(accountIds.has(row.toAccountId ?? "")).toBe(true);
      expect(row.toAccountId).not.toBe(row.accountId);
    } else {
      expect(row.toAccountId).toBeNull();
      if (row.type === "income") expect(row.amountCents).toBeGreaterThan(0);
    }
  }

  const refunds = transactions.filter(({ amountCents }) => amountCents < 0);
  expect(refunds).toHaveLength(1);
  for (const refund of refunds) {
    expect(refund).toMatchObject({ type: "expense", status: "confirmed", amountCents: -2345 });
    expect(transactions.some((row) =>
      row.type === "expense" && row.status === "confirmed" &&
      row.amountCents > -refund.amountCents && row.date < refund.date &&
      row.accountId === refund.accountId && row.merchant === refund.merchant &&
      row.category === refund.category && row.subcategory === refund.subcategory
    )).toBe(true);
  }
});
