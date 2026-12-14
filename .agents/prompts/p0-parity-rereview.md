You are gemini:neon (gemini-4-neon-high/high), the independent cross-family reviewer for task p0-parity, review 2. You are READ-ONLY: do not modify files or run shell commands, Git or tests.

Spec: P0 inline below. Changed files: packages/core/tests/muse-contract.test.ts and __snapshots__/muse-contract.test.ts.snap.

Scope: Prior FAIL only: 1 pin export keys & constants including Sets and SUBCATEGORIES. 2 cover missing pure helpers and wall clock. 3 cover keyword confidence, costco split, club/bank fee branches, refund matching by token and nearest single use, mismatched type/category. Also TS2769 dues type. Use only this prompt. No tools.
- Review 1: the full change for this task.
- Review 2+: ONLY the FAIL items from the previous review and the lines changed to fix them. Do not raise new minor issues outside that scope.

## Coordinator already verified (do not redo)
101 tests, 4 snapshots and 174 assertions pass against ORIGINAL modules, strict tsc clean. Snapshot values from original verified, including 24 server and 42 client exports and 23 constants.

## Diff
diff --git "a/scratch/before.test.ts" b/packages/core/tests/muse-contract.test.ts
index 80ffaf4..577694f 100644
--- "a/scratch/before.test.ts"
+++ b/packages/core/tests/muse-contract.test.ts
@@ -1,4 +1,4 @@
-import { describe, expect, test } from "bun:test";
+import { describe, expect, setSystemTime, test } from "bun:test";
 import { createHash } from "node:crypto";
 import { createReadStream } from "node:fs";
 import { createInterface } from "node:readline";
@@ -9,6 +9,18 @@ describe.each([
   ["server constants", server],
   ["client lib", client],
 ] as const)("%s", (_name, ledger) => {
+  test("pins runtime exports and constant values", () => {
+    const exports = Object.keys(ledger).sort();
+    const constants = Object.entries(ledger)
+      .filter(([, value]) => typeof value !== "function")
+      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
+    const serialized = JSON.stringify(Object.fromEntries(constants), (_key, value: unknown) =>
+      value instanceof Set ? { $set: [...value].sort() } : value,
+    );
+    expect(exports).toMatchSnapshot("sorted runtime exports");
+    expect(JSON.parse(serialized)).toMatchSnapshot("constant values");
+  });
+
   test("returns the ordered taxonomy for each transaction type", () => {
     expect(ledger.categoriesForType("expense")).toEqual([
       "Housing", "Groceries", "Dining", "酒水", "Transport", "Utilities & Subs",
@@ -26,6 +38,8 @@ describe.each([
     ["Juniper", "late dinner", "Dining"],
     ["Juniper", "红酒 dinner", "酒水"],
     ["Juniper", "学校午餐 lunch program", "Dining"],
+    ["Costco", "food court hot dog", "Dining"],
+    ["Costco", "ingredients for dinner", "Groceries"],
     ["  ", "", null],
     ["Juniper", "unmarked", null],
   ] as const)("suggests an expense category for %p / %p", (merchant, note, expected) => {
@@ -57,7 +71,7 @@ describe.each([
       subcategory: "银行手续费与罚金",
       basis: "银行退票费单独归账单与订阅 · 银行手续费与罚金",
     });
-    const dues = {
+    const dues: server.SpecificContentSuggestion = {
       category: "Entertainment",
       subcategory: "俱乐部会费",
       basis: "俱乐部会费归娱乐 · 俱乐部会费",
@@ -67,6 +81,32 @@ describe.each([
     expect(ledger.specificContentSuggestion("Juniper Club", "会费 + NSF")).toEqual(dues);
     expect(ledger.specificContentSuggestion("", "")).toBeNull();
   });
+
+  const specificCases: [string, string, server.SpecificContentSuggestion | null][] = [
+    ["Juniper Club", "club event", {
+      category: "Entertainment", subcategory: "活动与社交",
+      basis: "俱乐部活动归娱乐 · 活动与社交",
+    }],
+    ["Juniper Club", "club event swim lesson", null],
+    ["Juniper Club", "club event 儿童 swim lesson", {
+      category: "Kids & Education", subcategory: "课外班与私教",
+      basis: "孩子教育支出归育儿教育 · 课外班与私教",
+    }],
+    ["Juniper Club", "Club Gear sweater", {
+      category: "Shopping", subcategory: "儿童服饰",
+      basis: "Club Gear 孩子衣服归购物 · 儿童服饰",
+    }],
+    ["Juniper Club", "Intersections", {
+      category: "Dining", subcategory: "正餐", basis: "club restaurant 餐饮归餐饮",
+    }],
+    ["Juniper Club", "NSF", {
+      category: "Utilities & Subs", subcategory: "银行手续费与罚金",
+      basis: "银行退票费归账单与订阅 · 银行手续费与罚金",
+    }],
+  ];
+  test.each(specificCases)("classifies specific content for %p / %p", (merchant, note, expected) => {
+    expect(ledger.specificContentSuggestion(merchant, note)).toEqual(expected);
+  });
 });

 describe("server-only rules", () => {
@@ -77,26 +117,38 @@ describe("server-only rules", () => {
     ["Juniper Parking", "晚间停车", {
       category: "Transport", subcategory: "停车", confidence: "medium", basis: "按商户和内容判断",
     }],
-    ["Juniper", "late dinner", {
-      category: "Dining", subcategory: "正餐", confidence: "low",
-      basis: "只凭备注里的词猜测，把握不高，确认一下",
-    }],
     ["Juniper", "学校午餐 lunch program", {
       category: "Dining", subcategory: "孩子午餐", confidence: "high",
       basis: "school lunch provider 保持餐饮 · 孩子午餐",
     }],
     ["Juniper", "unclear", null],
     ["", "", null],
-  ] as const)("reports keyword confidence for %p / %p", (merchant, note, expected) => {
+  ] satisfies [string, string, server.KeywordSuggestion | null][])("reports keyword confidence for %p / %p", (merchant, note, expected) => {
     expect(server.keywordCategorySuggestion(merchant, note)).toEqual(expected);
   });

+  test("keeps a meal keyword in the note at low confidence", () => {
+    expect(server.keywordCategorySuggestion("Juniper", "late dinner")).toEqual({
+      category: "Dining", subcategory: "正餐", confidence: "low",
+      basis: "只凭备注里的词猜测，把握不高，确认一下",
+    });
+    expect(server.keywordCategorySuggestion("Late Dinner", "")).toBeNull();
+  });
+
   test("allows a blank subcategory and restricts the tax label to line items", () => {
     expect(server.isValidSubcategory("Groceries", "")).toBe(true);
+    expect(server.isValidSubcategory("Groceries", "肉类")).toBe(true);
     expect(server.isValidSubcategory("Groceries", "税费")).toBe(false);
     expect(server.isValidLineItemSubcategory("Groceries", "税费")).toBe(true);
     expect(server.isValidLineItemSubcategory("Groceries", "正餐")).toBe(false);
   });
+
+  test("distinguishes asset and debt account kinds", () => {
+    expect(server.isAssetKind("cash")).toBe(true);
+    expect(server.isAssetKind("investment")).toBe(true);
+    expect(server.isAssetKind("credit_card")).toBe(false);
+    expect(server.isAssetKind("liability")).toBe(false);
+  });
 });

 describe("client-only rules", () => {
@@ -138,6 +190,70 @@ describe("client-only rules", () => {
     expect(client.daysInMonth("2100-02")).toBe(28);
   });

+  test("formats calendar and weekday labels", () => {
+    expect(client.monthLabel("2104-02")).toBe("2104 年 2 月");
+    expect(client.monthTitle("2104-02")).toBe("2104年2月");
+    expect(client.monthShort("2104-02")).toBe("2月");
+    expect(client.weekdayOf("2104-02-29")).toBe(5);
+    expect(client.dayHeading("2104-02-29")).toBe("2月29日 周五");
+  });
+
+  test("computes the current day and month progress against a fixed local date", () => {
+    setSystemTime(new Date(2104, 1, 15, 12));
+    try {
+      expect(client.currentMonth()).toBe("2104-02");
+      expect(client.todayDate()).toBe("2104-02-15");
+      expect(client.isCurrentMonth("2104-02")).toBe(true);
+      expect(client.isCurrentMonth("2104-01")).toBe(false);
+      expect(client.isToday("2104-02-15")).toBe(true);
+      expect(client.isToday("2104-02-14")).toBe(false);
+      expect(["2104-01", "2104-02", "2104-03"].map(client.daysElapsed)).toEqual([31, 15, 0]);
+      expect(["2104-01", "2104-02", "2104-03"].map(client.daysRemainingExcludingToday)).toEqual([0, 14, 31]);
+      expect(["2104-01", "2104-02", "2104-03"].map(client.monthTimeProgress)).toEqual([1, 15 / 29, 0]);
+    } finally {
+      setSystemTime();
+    }
+  });
+
+  test("uses the display metadata for known and custom categories", () => {
+    expect(client.categoryMeta("Housing")).toEqual({ zh: "居住", color: "#0A84FF", icon: "home" });
+    expect(client.categoryMeta("Invented")).toEqual({ zh: "", color: "#8E8E93", icon: "tag" });
+    expect(client.categoryLabel("Housing")).toBe("居住");
+    expect(client.categoryLabel("Invented")).toBe("Invented");
+  });
+
+  test("distinguishes fixed bills from ordinary budgets at the thresholds", () => {
+    expect(client.isFixedBudgetCategory("Housing")).toBe(true);
+    expect(client.isFixedBudgetCategory("Dining")).toBe(false);
+    expect([98, 99, 100, 101].map((spent) => client.isBudgetPaidOff("Housing", spent, 100)))
+      .toEqual([false, true, true, false]);
+    expect(client.isBudgetPaidOff("Dining", 100, 100)).toBe(false);
+    expect(client.isBudgetPaidOff("Housing", 0, 0)).toBe(false);
+    expect([74, 75, 98, 99, 100, 101].map((spent) => client.budgetBarColor(spent, 100, "Housing")))
+      .toEqual(["var(--positive)", "var(--tertiary)", "var(--tertiary)", "var(--positive)", "var(--positive)", "var(--expense)"]);
+    expect([74, 75, 100, 101].map((spent) => client.budgetBarColor(spent, 100, "Dining")))
+      .toEqual(["var(--positive)", "var(--warn)", "var(--warn)", "var(--expense)"]);
+    expect(client.budgetBarColor(100, 0)).toBe("var(--positive)");
+  });
+
+  test("uses a single item subcategory and falls back to the row for tax-only items", () => {
+    const split = (subcategory: string, ...items: string[]) =>
+      client.splitLabel({ subcategory, lineItems: items.map((label) => ({ subcategory: label })) });
+    expect(split("正餐", "")).toBe("正餐");
+    expect(split("正餐", "快餐", "快餐", "")).toBe("快餐");
+    expect(split("正餐", "快餐", "税费")).toBe("");
+    expect(split("正餐", "税费")).toBe("正餐");
+    expect(split("", "税费")).toBe("税费");
+  });
+
+  test("formats only the quantity and unit price recorded on a line item", () => {
+    const item: client.LineItem = { name: "tea", subcategory: "咖啡奶茶", amountCents: 700 };
+    expect(client.lineItemMeta(item)).toBe("");
+    expect(client.lineItemMeta({ ...item, quantity: 2 })).toBe("× 2");
+    expect(client.lineItemMeta({ ...item, unitPriceCents: 0 })).toBe("单价 $0.00");
+    expect(client.lineItemMeta({ ...item, quantity: 2, unitPriceCents: 350 })).toBe("× 2 · 单价 $3.50");
+  });
+
   test("groups items in first-seen order and preserves signed subtotals", () => {
     const tea = { name: "tea", subcategory: "咖啡奶茶", amountCents: 235 };
     const tax = { name: "HST", subcategory: "税费", amountCents: 35 };
@@ -184,6 +300,51 @@ describe("client-only rules", () => {
       pairedIds: new Set(),
     });
   });
+
+  test("pairs an unmarked refund by a shared distinctive Latin token", () => {
+    const original = { ...purchase, merchant: "Club", note: "JUNIPER registration" };
+    const offset = { ...refund, merchant: "Club", note: "juniper adjustment" };
+    expect(client.findRefundPairs([original, offset])).toEqual({
+      pairs: [{ key: "refund-1-2", positive: original, negative: offset }],
+      pairedIds: new Set([1, 2]),
+    });
+  });
+
+  test.each(["club", "member", "charge", "会员课程", "gym"])(
+    "leaves an unmarked refund unpaired when it only shares %p",
+    (token) => {
+      const original = { ...purchase, merchant: token };
+      const offset = { ...refund, merchant: token, note: "" };
+      expect(client.findRefundPairs([original, offset])).toEqual({ pairs: [], pairedIds: new Set() });
+    },
+  );
+
+  test("pairs the nearest eligible purchase first and only uses each purchase once", () => {
+    const nearer = { ...purchase, id: 3, date: "2104-03-02" };
+    const secondRefund = { ...refund, id: 4 };
+    const thirdRefund = { ...refund, id: 5 };
+    expect(client.findRefundPairs([purchase, nearer, refund, secondRefund, thirdRefund])).toEqual({
+      pairs: [
+        { key: "refund-3-2", positive: nearer, negative: refund },
+        { key: "refund-1-4", positive: purchase, negative: secondRefund },
+      ],
+      pairedIds: new Set([3, 2, 1, 4]),
+    });
+  });
+
+  const incompatibleRefunds: [string, Partial<client.RefundPairTx>, Partial<client.RefundPairTx>][] = [
+    ["positive type", { type: "income" }, {}],
+    ["negative type", {}, { type: "transfer" }],
+    ["category", {}, { category: "Dining" }],
+    ["subcategory", {}, { subcategory: "运动户外" }],
+    ["amount", {}, { amountCents: -734 }],
+    ["merchant", {}, { merchant: "Lantern Studio" }],
+  ];
+  test.each(incompatibleRefunds)("leaves an explicit refund unpaired on %s mismatch", (_label, original, offset) => {
+    expect(client.findRefundPairs([{ ...purchase, ...original }, { ...refund, ...offset }])).toEqual({
+      pairs: [], pairedIds: new Set(),
+    });
+  });
 });

 test("pins the normalizeRefundAmount source with LF line endings", async () => {
diff --git a/packages/core/tests/__snapshots__/muse-contract.test.ts.snap b/packages/core/tests/__snapshots__/muse-contract.test.ts.snap
new file mode 100644
index 0000000..254161c
--- /dev/null
+++ b/packages/core/tests/__snapshots__/muse-contract.test.ts.snap
@@ -0,0 +1,672 @@
+// Bun Snapshot v1, https://bun.sh/docs/test/snapshots
+
+exports[`server constants pins runtime exports and constant values: sorted runtime exports 1`] = `
+[
+  "ACCOUNT_KINDS",
+  "ALL_CATEGORIES",
+  "CATEGORY_SEED",
+  "DOMAIN_SIGNALS",
+  "EXPENSE_CATEGORIES",
+  "INCOME_CATEGORIES",
+  "LEGACY_CATEGORY_DISPLAY_NAMES",
+  "NEW_CATEGORY_AMOUNT_THRESHOLD_CENTS",
+  "NEW_CATEGORY_COLORS",
+  "NEW_CATEGORY_MIN_OCCURRENCES",
+  "SUBCATEGORIES",
+  "TAX_SUBCATEGORY",
+  "TRANSFER_CATEGORY",
+  "TX_TYPES",
+  "categoriesForType",
+  "classifyLineItem",
+  "isAssetKind",
+  "isValidLineItemSubcategory",
+  "isValidSubcategory",
+  "keywordCategorySuggestion",
+  "specificContentSuggestion",
+  "subcategoriesForCategory",
+  "suggestExpenseCategory",
+  "suggestSubcategory",
+]
+`;
+
+exports[`server constants pins runtime exports and constant values: constant values 1`] = `
+{
+  "ACCOUNT_KINDS": [
+    "cash",
+    "investment",
+    "credit_card",
+    "liability",
+  ],
+  "ALL_CATEGORIES": [
+    "Housing",
+    "Groceries",
+    "Dining",
+    "酒水",
+    "Transport",
+    "Utilities & Subs",
+    "Shopping",
+    "Health",
+    "Travel",
+    "Entertainment",
+    "Kids & Education",
+    "Uncategorized",
+    "Salary",
+    "Other Income",
+    "Internal Transfer",
+  ],
+  "CATEGORY_SEED": {
+    "Dining": {
+      "color": "#FF9500",
+      "displayName": "餐饮",
+      "icon": "utensils",
+    },
+    "Entertainment": {
+      "color": "#A2845E",
+      "displayName": "娱乐",
+      "icon": "clapper",
+    },
+    "Groceries": {
+      "color": "#34C759",
+      "displayName": "买菜",
+      "icon": "cart",
+    },
+    "Health": {
+      "color": "#FF3B30",
+      "displayName": "医疗",
+      "icon": "pill",
+    },
+    "Housing": {
+      "color": "#5856D6",
+      "displayName": "居住",
+      "icon": "home",
+    },
+    "Internal Transfer": {
+      "color": "#636366",
+      "displayName": "转账",
+      "icon": "repeat",
+    },
+    "Kids & Education": {
+      "color": "#5E5CE6",
+      "displayName": "育儿教育",
+      "icon": "graduation",
+    },
+    "Other Income": {
+      "color": "#30B0C7",
+      "displayName": "其他收入",
+      "icon": "coins",
+    },
+    "Salary": {
+      "color": "#248A3D",
+      "displayName": "工资",
+      "icon": "briefcase",
+    },
+    "Shopping": {
+      "color": "#FF2D55",
+      "displayName": "购物",
+      "icon": "bag",
+    },
+    "Transport": {
+      "color": "#007AFF",
+      "displayName": "交通",
+      "icon": "car",
+    },
+    "Travel": {
+      "color": "#30B0C7",
+      "displayName": "旅行",
+      "icon": "plane",
+    },
+    "Uncategorized": {
+      "color": "#8E8E93",
+      "displayName": "未分类",
+      "icon": "tag",
+    },
+    "Utilities & Subs": {
+      "color": "#FFCC00",
+      "displayName": "账单与订阅",
+      "icon": "zap",
+    },
+    "酒水": {
+      "color": "#AF52DE",
+      "displayName": "酒水",
+      "icon": "wine",
+    },
+  },
+  "DOMAIN_SIGNALS": [
+    {
+      "category": "宠物",
+      "color": "#FF9500",
+      "defaultSubcategory": "宠物用品",
+      "icon": "paw",
+      "keywords": [
+        "宠物",
+        "pet valu",
+        "petsmart",
+        "pet store",
+        "猫粮",
+        "狗粮",
+        "猫砂",
+        "兽医",
+        "veterinary",
+        "pet",
+      ],
+      "kind": "category",
+      "name": "宠物",
+      "synonyms": [
+        "宠物",
+        "宠物用品",
+        "猫狗",
+        "猫",
+        "狗",
+        "pet",
+      ],
+    },
+    {
+      "category": "Kids & Education",
+      "color": "#5E5CE6",
+      "defaultSubcategory": "学费与托育",
+      "icon": "graduation",
+      "keywords": [
+        "学费",
+        "托育",
+        "兴趣班",
+        "课外班",
+        "补习",
+        "幼儿园学费",
+        "tuition",
+        "daycare",
+        "childcare",
+        "aquakids",
+        "夏令营",
+        "day camp",
+      ],
+      "kind": "category",
+      "name": "Kids & Education",
+      "synonyms": [
+        "kids & education",
+        "kids and education",
+        "孩子教育",
+        "学费与托育",
+        "课外班与私教",
+      ],
+    },
+    {
+      "category": "Housing",
+      "color": "#5856D6",
+      "defaultSubcategory": "",
+      "icon": "hammer",
+      "keywords": [
+        "装修",
+        "建材",
+        "renovation",
+        "翻新",
+        "油漆工",
+        "地板安装",
+      ],
+      "kind": "subcategory",
+      "name": "装修",
+      "synonyms": [
+        "装修",
+      ],
+    },
+  ],
+  "EXPENSE_CATEGORIES": [
+    "Housing",
+    "Groceries",
+    "Dining",
+    "酒水",
+    "Transport",
+    "Utilities & Subs",
+    "Shopping",
+    "Health",
+    "Travel",
+    "Entertainment",
+    "Kids & Education",
+    "Uncategorized",
+  ],
+  "INCOME_CATEGORIES": [
+    "Salary",
+    "Other Income",
+  ],
+  "LEGACY_CATEGORY_DISPLAY_NAMES": {
+    "Dining": [
+      "餐饮 Dining",
+    ],
+    "Entertainment": [
+      "娱乐 Entertainment",
+    ],
+    "Groceries": [
+      "买菜 Groceries",
+    ],
+    "Health": [
+      "医疗 Health",
+    ],
+    "Housing": [
+      "居住 Housing",
+    ],
+    "Internal Transfer": [
+      "转账 Internal Transfer",
+    ],
+    "Kids & Education": [
+      "Kids & Education",
+    ],
+    "Other Income": [
+      "其他收入 Other Income",
+    ],
+    "Salary": [
+      "工资 Salary",
+    ],
+    "Shopping": [
+      "购物 Shopping",
+    ],
+    "Transport": [
+      "交通 Transport",
+    ],
+    "Travel": [
+      "旅行 Travel",
+    ],
+    "Uncategorized": [
+      "未分类 Uncategorized",
+    ],
+    "Utilities & Subs": [
+      "Utilities & Subs",
+    ],
+  },
+  "NEW_CATEGORY_AMOUNT_THRESHOLD_CENTS": 20000,
+  "NEW_CATEGORY_COLORS": [
+    "#FF9500",
+    "#5E5CE6",
+    "#64D2FF",
+    "#BF5AF2",
+    "#FF6482",
+    "#32ADE6",
+    "#66D4CF",
+    "#AC8E68",
+  ],
+  "NEW_CATEGORY_MIN_OCCURRENCES": 2,
+  "SUBCATEGORIES": {
+    "Dining": [
+      "正餐",
+      "快餐",
+      "咖啡奶茶",
+      "外卖",
+      "小吃甜点",
+      "孩子午餐",
+    ],
+    "Entertainment": [
+      "电影/演出",
+      "游戏",
+      "书影音",
+      "其他娱乐",
+      "俱乐部会费",
+      "活动与社交",
+    ],
+    "Groceries": [
+      "肉类",
+      "蔬菜水果",
+      "主食粮油",
+      "调料干货",
+      "零食饮料",
+      "熟食",
+      "乳制品",
+      "冷冻食品",
+      "其他食材",
+    ],
+    "Health": [
+      "药品",
+      "门诊/牙科",
+      "保险",
+      "健身",
+    ],
+    "Housing": [
+      "房租/房贷",
+      "物业/地税",
+      "维修",
+      "家具家电",
+    ],
+    "Internal Transfer": [],
+    "Kids & Education": [
+      "学费与托育",
+      "课外班与私教",
+      "营地项目",
+      "校园餐饮与杂费",
+    ],
+    "Other Income": [
+      "退款",
+      "利息",
+      "其他",
+    ],
+    "Salary": [
+      "工资",
+      "奖金",
+    ],
+    "Shopping": [
+      "衣物",
+      "家居日用",
+      "电子产品",
+      "孩子用品",
+      "运动户外",
+      "个护美容",
+      "其他购物",
+      "儿童服饰",
+    ],
+    "Transport": [
+      "油费/充电",
+      "停车",
+      "公共交通",
+      "维修保养",
+      "罚单",
+      "保险/牌照",
+    ],
+    "Travel": [
+      "机票",
+      "住宿",
+      "交通",
+      "餐饮",
+      "门票活动",
+    ],
+    "Uncategorized": [],
+    "Utilities & Subs": [
+      "水电燃气",
+      "网络/手机",
+      "订阅服务",
+      "其他账单",
+      "银行手续费与罚金",
+    ],
+    "酒水": [
+      "啤酒",
+      "葡萄酒",
+      "烈酒",
+      "其他酒水",
+    ],
+  },
+  "TAX_SUBCATEGORY": "税费",
+  "TRANSFER_CATEGORY": "Internal Transfer",
+  "TX_TYPES": [
+    "expense",
+    "income",
+    "transfer",
+  ],
+}
+`;
+
+exports[`client lib pins runtime exports and constant values: sorted runtime exports 1`] = `
+[
+  "ACCOUNT_KIND_LABELS",
+  "CATEGORY_META",
+  "EXPENSE_CATEGORIES",
+  "FIXED_BUDGET_CATEGORIES",
+  "INCOME_CATEGORIES",
+  "SUBCATEGORIES",
+  "TAX_SUBCATEGORY",
+  "TRANSFER_CATEGORY",
+  "WEEKDAY_LABELS",
+  "budgetBarColor",
+  "categoriesForType",
+  "categoryLabel",
+  "categoryMeta",
+  "centsToDollarInput",
+  "classifyLineItem",
+  "currentMonth",
+  "dayHeading",
+  "daysElapsed",
+  "daysInMonth",
+  "daysRemainingExcludingToday",
+  "findRefundPairs",
+  "fmtMoney",
+  "groupLineItems",
+  "isBudgetPaidOff",
+  "isCurrentMonth",
+  "isFixedBudgetCategory",
+  "isToday",
+  "lineItemMeta",
+  "monthLabel",
+  "monthShort",
+  "monthTimeProgress",
+  "monthTitle",
+  "parseDollarsToCents",
+  "parseSignedDollarsToCents",
+  "shiftMonth",
+  "specificContentSuggestion",
+  "splitLabel",
+  "subcategoriesForCategory",
+  "suggestExpenseCategory",
+  "suggestSubcategory",
+  "todayDate",
+  "weekdayOf",
+]
+`;
+
+exports[`client lib pins runtime exports and constant values: constant values 1`] = `
+{
+  "ACCOUNT_KIND_LABELS": {
+    "cash": "现金",
+    "credit_card": "信用卡",
+    "investment": "投资",
+    "liability": "负债",
+  },
+  "CATEGORY_META": {
+    "Dining": {
+      "color": "#FF9F0A",
+      "icon": "utensils",
+      "zh": "餐饮",
+    },
+    "Entertainment": {
+      "color": "#FF375F",
+      "icon": "clapper",
+      "zh": "娱乐",
+    },
+    "Groceries": {
+      "color": "#34C759",
+      "icon": "cart",
+      "zh": "买菜",
+    },
+    "Health": {
+      "color": "#FF6961",
+      "icon": "pill",
+      "zh": "医疗",
+    },
+    "Housing": {
+      "color": "#0A84FF",
+      "icon": "home",
+      "zh": "居住",
+    },
+    "Internal Transfer": {
+      "color": "#8E8E93",
+      "icon": "repeat",
+      "zh": "转账",
+    },
+    "Kids & Education": {
+      "color": "#5E5CE6",
+      "icon": "graduation",
+      "zh": "育儿教育",
+    },
+    "Other Income": {
+      "color": "#FFD60A",
+      "icon": "coins",
+      "zh": "其他收入",
+    },
+    "Salary": {
+      "color": "#30D158",
+      "icon": "briefcase",
+      "zh": "工资",
+    },
+    "Shopping": {
+      "color": "#BF5AF2",
+      "icon": "bag",
+      "zh": "购物",
+    },
+    "Transport": {
+      "color": "#64D2FF",
+      "icon": "car",
+      "zh": "交通",
+    },
+    "Travel": {
+      "color": "#00C7BE",
+      "icon": "plane",
+      "zh": "旅行",
+    },
+    "Uncategorized": {
+      "color": "#8E8E93",
+      "icon": "tag",
+      "zh": "未分类",
+    },
+    "Utilities & Subs": {
+      "color": "#5AC8FA",
+      "icon": "zap",
+      "zh": "账单与订阅",
+    },
+    "人情往来": {
+      "color": "#FFD60A",
+      "icon": "gift",
+      "zh": "人情往来",
+    },
+    "其他": {
+      "color": "#8E8E93",
+      "icon": "tag",
+      "zh": "其他",
+    },
+    "生意支出": {
+      "color": "#0A84FF",
+      "icon": "briefcase",
+      "zh": "生意支出",
+    },
+    "酒水": {
+      "color": "#AC8E68",
+      "icon": "wine",
+      "zh": "酒水",
+    },
+  },
+  "EXPENSE_CATEGORIES": [
+    "Housing",
+    "Groceries",
+    "Dining",
+    "酒水",
+    "Transport",
+    "Utilities & Subs",
+    "Shopping",
+    "Health",
+    "Travel",
+    "Entertainment",
+    "Kids & Education",
+    "Uncategorized",
+  ],
+  "FIXED_BUDGET_CATEGORIES": {
+    "$set": [
+      "Housing",
+      "Kids & Education",
+      "Utilities & Subs",
+    ],
+  },
+  "INCOME_CATEGORIES": [
+    "Salary",
+    "Other Income",
+  ],
+  "SUBCATEGORIES": {
+    "Dining": [
+      "正餐",
+      "快餐",
+      "咖啡奶茶",
+      "外卖",
+      "小吃甜点",
+      "孩子午餐",
+    ],
+    "Entertainment": [
+      "电影/演出",
+      "游戏",
+      "书影音",
+      "其他娱乐",
+      "俱乐部会费",
+      "活动与社交",
+    ],
+    "Groceries": [
+      "肉类",
+      "蔬菜水果",
+      "主食粮油",
+      "调料干货",
+      "零食饮料",
+      "熟食",
+      "乳制品",
+      "冷冻食品",
+      "其他食材",
+    ],
+    "Health": [
+      "药品",
+      "门诊/牙科",
+      "保险",
+      "健身",
+    ],
+    "Housing": [
+      "房租/房贷",
+      "物业/地税",
+      "维修",
+      "家具家电",
+    ],
+    "Internal Transfer": [],
+    "Kids & Education": [
+      "学费与托育",
+      "课外班与私教",
+      "营地项目",
+      "校园餐饮与杂费",
+    ],
+    "Other Income": [
+      "退款",
+      "利息",
+      "其他",
+    ],
+    "Salary": [
+      "工资",
+      "奖金",
+    ],
+    "Shopping": [
+      "衣物",
+      "家居日用",
+      "电子产品",
+      "孩子用品",
+      "运动户外",
+      "个护美容",
+      "其他购物",
+      "儿童服饰",
+    ],
+    "Transport": [
+      "油费/充电",
+      "停车",
+      "公共交通",
+      "维修保养",
+      "罚单",
+      "保险/牌照",
+    ],
+    "Travel": [
+      "机票",
+      "住宿",
+      "交通",
+      "餐饮",
+      "门票活动",
+    ],
+    "Uncategorized": [],
+    "Utilities & Subs": [
+      "水电燃气",
+      "网络/手机",
+      "订阅服务",
+      "其他账单",
+      "银行手续费与罚金",
+    ],
+    "酒水": [
+      "啤酒",
+      "葡萄酒",
+      "烈酒",
+      "其他酒水",
+    ],
+  },
+  "TAX_SUBCATEGORY": "税费",
+  "TRANSFER_CATEGORY": "Internal Transfer",
+  "WEEKDAY_LABELS": [
+    "日",
+    "一",
+    "二",
+    "三",
+    "四",
+    "五",
+    "六",
+  ],
+}
+`;
(Read the files above for context if needed; do not search the whole repository.)

## Checkpoints
1. Resolve only prior three findings against the changes. 2. Check deterministic tests and TS2769 fix. No new scope.

## Reply (English, ≤ 150 words), EXACTLY this format (pasted into .agents/REVIEWS.md)

## p0-parity - review 2 - gemini:neon (gemini-4-neon-high/high) - <date>
VERDICT: PASS | FAIL | BLOCKED
| # | Severity (critical/major/minor) | File:line | Defect | Fix |
|---|---|---|---|---|
Categories: <comma list from boundary, test, compat, infra, spec>

PASS = no critical/major defect (minor-only may PASS with notes). Real defects only, no style nits. BLOCKED = missing evidence or an external dependency; say what is missing.
