import { expect, test } from "bun:test";
import { TAX_SUBCATEGORY } from "../../../packages/core/src/index";
import { generateFakeSeed } from "../../../scripts/seed-fake";
import { openBunLedgerDb } from "../src/data/bun-db";
import {
  addAccount, addTransaction, calibrateAccount, computeConfirmedDayTotals, createCategory,
  createSubcategory, deleteAccount, deleteCategory, deleteSubcategory, deleteTransaction,
  ensureTaxonomySeeded, formatLocalDate, formatLocalMonth, getMonthOverview, getNetWorth,
  getNetWorthHistory, listCategories, listFlow, mergeCategories, mergeSubcategories,
  recordNetWorthSnapshot, renameCategory, renameSubcategory, runMigrations, setCategoryBudget,
  setMonthlyBudget, updateTransaction,
} from "../src/data";

function testLedger() {
  const ledger = openBunLedgerDb(":memory:");
  runMigrations(ledger);
  ensureTaxonomySeeded(ledger);
  return ledger;
}

const groceries = {
  date: "2400-01-15", type: "expense", category: "Groceries", subcategory: "蔬菜水果",
  amountCents: 1000,
} as const;
const toronto = "America/Toronto";

test("deleting a custom category leaves its migrated transaction editable and preserves tax", () => {
  const ledger = testLedger();
  const category = "纸鲸用品";
  const subcategory = "练习用品";
  createCategory(ledger, { name: category });
  createSubcategory(ledger, { category, name: subcategory });
  const { id } = addTransaction(ledger, {
    ...groceries, category, subcategory,
    lineItems: [
      { name: "练习本", subcategory, amountCents: 900 },
      { name: "税", subcategory: TAX_SUBCATEGORY, amountCents: 100 },
    ],
  });

  expect(deleteCategory(ledger, { category })).toEqual({ ok: true, migrated: 1 });
  const migrated = listFlow(ledger, { month: "2400-01" }).items;
  expect(updateTransaction(ledger, { id, note: "补充备注" })).toEqual({ ok: true });
  expect(migrated).toMatchObject([{
    id, category: "Uncategorized", subcategory: "",
    lineItems: [
      { name: "练习本", subcategory: "", amountCents: 900 },
      { name: "税", subcategory: TAX_SUBCATEGORY, amountCents: 100 },
    ],
  }]);
});

test("creating a category with a merged category's name returns a localized error", () => {
  const ledger = testLedger();
  const category = "纸鲸用品";
  createCategory(ledger, { name: category });
  mergeCategories(ledger, { from: category, to: "Uncategorized" });

  expect(() => createCategory(ledger, { name: category }))
    .toThrow(/^分类「纸鲸用品」已存在或已归档$/);
});

test("reconciles the fake ledger across months, categories, days and both transfer legs", () => {
  const ledger = testLedger();
  const fixture = generateFakeSeed();
  const ids = new Map(fixture.accounts.map((account) => [account.id, addAccount(ledger, account).id]));
  for (const tx of fixture.transactions) {
    addTransaction(ledger, {
      ...tx,
      accountId: ids.get(tx.accountId)!,
      toAccountId: tx.toAccountId ? ids.get(tx.toAccountId)! : null,
    });
  }

  expect(["2399-12", "2400-01", "2400-02"].map((month) => {
    const result = getMonthOverview(ledger, { month });
    return [result.totalExpenseCents, result.totalIncomeCents, result.netCashFlowCents];
  })).toEqual([[12345, 250000, 237655], [5705, 251000, 245295], [5678, 252000, 246322]]);

  const dec = getMonthOverview(ledger, { month: "2399-12" });
  expect(dec.pendingByCategory).toEqual([{ category: "Dining", totalCents: 6789, count: 1 }]);
  expect(dec.byCategory).toEqual([{ category: "Groceries", totalCents: 12345 }]);
  expect(dec.dailyExpenses).toEqual([{ date: "2399-12-06", totalCents: 12345 }]);
  expect(listFlow(ledger, { month: "2399-12" }).items[0]).toMatchObject({
    amountCents: 6789, status: "pending",
  });
  expect(computeConfirmedDayTotals(listFlow(ledger, { month: "2399-12" }).items)).toEqual([
    { date: "2399-12-01", incomeCents: 250000, expenseCents: 0 },
    { date: "2399-12-06", incomeCents: 0, expenseCents: 12345 },
  ]);

  const jan = getMonthOverview(ledger, { month: "2400-01" });
  expect(jan.dailyExpenses).toEqual([
    { date: "2400-01-03", totalCents: -2345 },
    { date: "2400-01-15", totalCents: 8050 },
  ]);
  expect(jan.dailyIncome).toEqual([{ date: "2400-01-01", totalCents: 251000 }]);
  expect(jan.byCategory).toEqual([{ category: "Groceries", totalCents: 5705 }]);
  expect(jan.incomeByCategory).toEqual([{ category: "Salary", totalCents: 251000 }]);
  expect(jan.bySubcategory).toEqual([
    { category: "Salary", subcategory: "工资", totalCents: 251000 },
    { category: "Groceries", subcategory: "蔬菜水果", totalCents: 5705 },
  ]);
  expect(listFlow(ledger, { month: "2400-01", type: "transfer" }).items).toMatchObject([
    { category: "Internal Transfer", amountCents: 40000 },
  ]);
  expect(getNetWorth(ledger)).toEqual({
    netWorthCents: 729272, cashCents: 729272, investmentCents: 0, creditCardCents: 0, liabilityCents: 0,
    accounts: [
      { id: 1, name: fixture.accounts[0].name, kind: "cash", balanceCents: 689272 },
      { id: 2, name: fixture.accounts[1].name, kind: "cash", balanceCents: 40000 },
    ],
  });
});

test("budgets use net confirmed spending and the Toronto calendar", () => {
  const ledger = testLedger();
  const now = new Date("2026-02-01T04:30:00Z");
  const january = { month: "2026-01", now, timeZone: toronto };
  expect(getMonthOverview(ledger, january).dailyRemainingCents).toBeNull();
  addTransaction(ledger, { ...groceries, date: "2026-01-31" });
  addTransaction(ledger, { ...groceries, date: "2026-01-31", amountCents: 2000, status: "pending" });
  setMonthlyBudget(ledger, { amountCents: 4500 });
  setCategoryBudget(ledger, { category: "Groceries", limitCents: 1200 });
  expect(getMonthOverview(ledger, january)).toMatchObject({
    totalExpenseCents: 1000, monthlyBudgetCents: 4500, dailyRemainingCents: 3500,
    categoryBudgets: [{ category: "Groceries", limitCents: 1200 }],
  });
  const earlier = new Date("2026-01-22T04:30:00Z");
  expect(getMonthOverview(ledger, { ...january, now: earlier }).dailyRemainingCents).toBe(350);
  expect(getMonthOverview(ledger, { ...january, month: "2026-02" }).dailyRemainingCents).toBeNull();
  setMonthlyBudget(ledger, { amountCents: 0 });
  expect(getMonthOverview(ledger, january).dailyRemainingCents).toBe(0);
  setMonthlyBudget(ledger, { amountCents: null });
  setCategoryBudget(ledger, { category: "Groceries", limitCents: null });
  expect(getMonthOverview(ledger, january)).toMatchObject({
    monthlyBudgetCents: null, dailyRemainingCents: null, categoryBudgets: [],
  });
  expect(() => setCategoryBudget(ledger, { category: "Salary", limitCents: 100 })).toThrow();
  expect(() => setCategoryBudget(ledger, { category: "Groceries", limitCents: 0 })).toThrow();
});

test("both refund input forms net the original category below zero without recording income", () => {
  const ledger = testLedger();
  addTransaction(ledger, groceries);
  addTransaction(ledger, { ...groceries, amountCents: -2345, isRefund: false });
  addTransaction(ledger, {
    ...groceries, amountCents: 2345, isRefund: true,
    lineItems: [{ name: "纸袋苹果", subcategory: "蔬菜水果", amountCents: 2345 }],
  });
  const month = "2400-01";
  const result = getMonthOverview(ledger, { month });
  expect(result).toMatchObject({
    totalIncomeCents: 0, totalExpenseCents: -3690, netCashFlowCents: 3690,
    byCategory: [{ category: "Groceries", totalCents: -3690 }],
    bySubcategory: [{ category: "Groceries", subcategory: "蔬菜水果", totalCents: -3690 }],
    dailyExpenses: [{ date: groceries.date, totalCents: -3690 }],
    dailyIncome: [],
  });
  expect(listFlow(ledger, { month }).items.map((row) => row.amountCents)).toEqual([-2345, -2345, 1000]);
  expect(listFlow(ledger, { month }).items[0]!.lineItems[0]!.amountCents).toBe(-2345);
  addTransaction(ledger, { ...groceries, amountCents: 3690 });
  expect(getMonthOverview(ledger, { month }).byCategory)
    .toEqual([{ category: "Groceries", totalCents: 0 }]);
});

test("rejects invalid signed amounts, dates, taxonomy, transfers and unbalanced detail", () => {
  const ledger = testLedger();
  for (const amountCents of [0, -0, 0.01, 10_000_000_001, -10_000_000_001]) {
    expect(() => addTransaction(ledger, { ...groceries, amountCents })).toThrow();
  }
  for (const date of ["2400-2-01", "2400-04-31", "2300-02-29", "2400-01-01Z", "0000-01-01"]) {
    expect(() => addTransaction(ledger, { ...groceries, date })).toThrow();
  }
  for (const month of ["2400-1", "2400-00", "2400-13", "2400-01\n"]) {
    expect(() => getMonthOverview(ledger, { month })).toThrow();
    expect(() => listFlow(ledger, { month })).toThrow();
  }
  expect(() => addTransaction(ledger, { ...groceries, category: "Salary" })).toThrow();
  expect(() => addTransaction(ledger, { ...groceries, subcategory: "正餐" })).toThrow();
  expect(() => addTransaction(ledger, {
    ...groceries, lineItems: [{ name: "不匹配", amountCents: 1 }],
  })).toThrow(/合计/);
  expect(() => addTransaction(ledger, {
    ...groceries, lineItems: [{ name: "无效小类", subcategory: "正餐", amountCents: 1000 }],
  })).toThrow(/小类/);
  expect(() => addTransaction(ledger, {
    ...groceries, category: "Salary", subcategory: "", type: "income", amountCents: -1000,
  })).toThrow();
  expect(() => addTransaction(ledger, {
    ...groceries, category: "Salary", subcategory: "", type: "income", isRefund: true,
  })).toThrow();
  const accountId = addAccount(ledger, { name: "账户", kind: "cash" }).id;
  const transfer = { ...groceries, type: "transfer", category: "Internal Transfer", subcategory: "", accountId } as const;
  expect(() => addTransaction(ledger, transfer)).toThrow(/转入账户/);
  expect(() => addTransaction(ledger, { ...transfer, toAccountId: accountId })).toThrow(/相同/);
  expect(() => addTransaction(ledger, { ...transfer, toAccountId: accountId + 1 })).toThrow(/foreign key/i);
  expect(listFlow(ledger, { month: "2400-01" }).items).toEqual([]);
});

test("flow uses SQL ordering, Chinese and canonical aliases, split filters and confirmed day totals", () => {
  const ledger = testLedger();
  const early = addTransaction(ledger, { ...groceries, time: "09:15", merchant: "AzUre" }).id;
  const split = addTransaction(ledger, {
    ...groceries, time: "09:30", merchant: "晚市", note: "纸鲸商场",
    subcategory: "", lineItems: [
      { name: "金柚", subcategory: "蔬菜水果", amountCents: 900 },
      { name: "税", subcategory: "税费", amountCents: 100 },
    ],
  }).id;
  const pending = addTransaction(ledger, {
    ...groceries, subcategory: "", time: "09:30", status: "pending",
  }).id;
  const older = addTransaction(ledger, { ...groceries, date: "2400-01-14" }).id;
  const later = addTransaction(ledger, { ...groceries, date: "2400-01-16" }).id;
  renameCategory(ledger, { category: "Groceries", displayName: "菜篮子" });
  const month = "2400-01";
  const ids = (filters: Omit<Parameters<typeof listFlow>[1], "month"> = {}) =>
    listFlow(ledger, { month, ...filters }).items.map((row) => row.id);
  expect(ids()).toEqual([later, pending, split, early, older]);
  expect(ids({ date: groceries.date, type: "expense", category: "Groceries" })).toEqual([pending, split, early]);
  expect(ids({ subcategory: "__none__" })).toEqual([pending]);
  expect(ids({ subcategory: "蔬菜水果" })).toEqual([later, split, early, older]);
  for (const query of ["买菜", "菜篮子", "GROCERIES"]) {
    expect(ids({ query })).toEqual(ids());
  }
  expect(ids({ query: " AZURE  " })).toEqual([early]);
  expect(ids({ query: "纸鲸" })).toEqual([split]);
  expect(ids({ query: "金柚" })).toEqual([split]);
  expect(ids({ query: "蔬菜水果" })).toEqual([later, early, older]);
  expect(getMonthOverview(ledger, { month }).bySubcategory).toEqual([
    { category: "Groceries", subcategory: "蔬菜水果", totalCents: 3900 },
    { category: "Groceries", subcategory: "税费", totalCents: 100 },
  ]);
  expect(computeConfirmedDayTotals(listFlow(ledger, { month }).items)).toEqual([
    { date: "2400-01-14", incomeCents: 0, expenseCents: 1000 },
    { date: "2400-01-15", incomeCents: 0, expenseCents: 2000 },
    { date: "2400-01-16", incomeCents: 0, expenseCents: 1000 },
  ]);
});
