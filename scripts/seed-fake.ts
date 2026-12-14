/** P0 fixture with synthetic IDs and amounts in integer CAD cents. */
export function generateFakeSeed() {
  const spending = "fake-account-spending";
  const savings = "fake-account-savings";

  return {
    currency: "CAD",
    accounts: [
      { id: spending, name: "虚构日用账户", kind: "cash" },
      { id: savings, name: "虚构储蓄账户", kind: "cash" },
    ],
    transactions: [
      {
        id: "fake-tx-dec-salary", date: "2399-12-01",
        type: "income", status: "confirmed", amountCents: 250_000,
        merchant: "雾铃纸鸢工坊", category: "Salary", subcategory: "工资",
        accountId: spending, toAccountId: null,
      },
      {
        id: "fake-tx-dec-groceries", date: "2399-12-06",
        type: "expense", status: "confirmed", amountCents: 12_345,
        merchant: "云柚七号菜铺", category: "Groceries", subcategory: "蔬菜水果",
        accountId: spending, toAccountId: null,
      },
      {
        id: "fake-tx-dec-pending", date: "2399-12-31",
        type: "expense", status: "pending", amountCents: 6_789,
        merchant: "铜蛙月饼铺", category: "Dining", subcategory: "小吃甜点",
        accountId: spending, toAccountId: null,
      },
      {
        id: "fake-tx-jan-salary", date: "2400-01-01",
        type: "income", status: "confirmed", amountCents: 251_000,
        merchant: "雾铃纸鸢工坊", category: "Salary", subcategory: "工资",
        accountId: spending, toAccountId: null,
      },
      {
        id: "fake-tx-jan-refund", date: "2400-01-03",
        type: "expense", status: "confirmed", amountCents: -2_345,
        merchant: "云柚七号菜铺", category: "Groceries", subcategory: "蔬菜水果",
        accountId: spending, toAccountId: null,
      },
      {
        id: "fake-tx-jan-transfer", date: "2400-01-07",
        type: "transfer", status: "confirmed", amountCents: 40_000,
        merchant: "星瓷存钱所", category: "Internal Transfer", subcategory: "",
        accountId: spending, toAccountId: savings,
      },
      {
        id: "fake-tx-jan-groceries", date: "2400-01-15",
        type: "expense", status: "confirmed", amountCents: 8_050,
        merchant: "云柚七号菜铺", category: "Groceries", subcategory: "蔬菜水果",
        accountId: spending, toAccountId: null,
      },
      {
        id: "fake-tx-feb-salary", date: "2400-02-01",
        type: "income", status: "confirmed", amountCents: 252_000,
        merchant: "雾铃纸鸢工坊", category: "Salary", subcategory: "工资",
        accountId: spending, toAccountId: null,
      },
      {
        id: "fake-tx-feb-dining", date: "2400-02-29",
        type: "expense", status: "confirmed", amountCents: 5_678,
        merchant: "蓝栗纸舟食堂", category: "Dining", subcategory: "正餐",
        accountId: spending, toAccountId: null,
      },
    ],
  } as const;
}

if (import.meta.main) {
  console.log(JSON.stringify(generateFakeSeed(), null, 2));
}
