import { describe, expect, setSystemTime, test } from "bun:test";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import * as client from "../../../client/src/lib";
import * as server from "../../../server/src/constants";

describe.each([
  ["server constants", server],
  ["client lib", client],
] as const)("%s", (_name, ledger) => {
  test("pins runtime exports and constant values", () => {
    const exports = Object.keys(ledger).sort();
    const constants = Object.entries(ledger)
      .filter(([, value]) => typeof value !== "function")
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const serialized = JSON.stringify(Object.fromEntries(constants), (_key, value: unknown) =>
      value instanceof Set ? { $set: [...value].sort() } : value,
    );
    expect(exports).toMatchSnapshot("sorted runtime exports");
    expect(JSON.parse(serialized)).toMatchSnapshot("constant values");
  });

  test("returns the ordered taxonomy for each transaction type", () => {
    expect(ledger.categoriesForType("expense")).toEqual([
      "Housing", "Groceries", "Dining", "酒水", "Transport", "Utilities & Subs",
      "Shopping", "Health", "Travel", "Entertainment", "Kids & Education",
      "Uncategorized",
    ]);
    expect(ledger.categoriesForType("income")).toEqual(["Salary", "Other Income"]);
    expect(ledger.categoriesForType("transfer")).toEqual(["Internal Transfer"]);
    expect(ledger.subcategoriesForCategory("Invented")).toEqual([]);
  });

  test.each([
    ["  Lantern SUPERMARKET ", "买菜做 lunch", "Groceries"],
    ["Juniper Coffee", "食材", "Dining"],
    ["Juniper", "late dinner", "Dining"],
    ["Juniper", "红酒 dinner", "酒水"],
    ["Juniper", "学校午餐 lunch program", "Dining"],
    ["Costco", "food court hot dog", "Dining"],
    ["Costco", "ingredients for dinner", "Groceries"],
    ["  ", "", null],
    ["Juniper", "unmarked", null],
  ] as const)("suggests an expense category for %p / %p", (merchant, note, expected) => {
    expect(ledger.suggestExpenseCategory(merchant, note)).toBe(expected);
  });

  test.each([
    ["Dining", "Juniper", "学校午餐 lunch program", "孩子午餐"],
    ["Kids & Education", "Juniper", "儿童 swim lesson", "课外班与私教"],
    ["Dining", "", "", ""],
    ["Invented", "Juniper Coffee", "晚餐", ""],
  ] as const)("suggests a subcategory in %s for %p / %p", (category, merchant, note, expected) => {
    expect(ledger.suggestSubcategory(category, merchant, note)).toBe(expected);
  });

  test.each([
    ["  sweet fries 薯条  ", "Dining", "小吃甜点"],
    ["冻品 frozen cookie", "Groceries", "冷冻食品"],
    [" HST ", "Invented", "税费"],
    [" ", "Dining", ""],
    ["unmarked", "Groceries", ""],
  ] as const)("classifies item %p for %s", (name, category, expected) => {
    expect(ledger.classifyLineItem(name, category)).toBe(expected);
  });

  test("uses the absolute amount for combined dues and bank fees", () => {
    expect(ledger.specificContentSuggestion("Juniper Club", "会费 + NSF", -10000)).toEqual({
      category: "Utilities & Subs",
      subcategory: "银行手续费与罚金",
      basis: "银行退票费单独归账单与订阅 · 银行手续费与罚金",
    });
    const dues: server.SpecificContentSuggestion = {
      category: "Entertainment",
      subcategory: "俱乐部会费",
      basis: "俱乐部会费归娱乐 · 俱乐部会费",
    };
    expect(ledger.specificContentSuggestion("Juniper Club", "会费 + NSF", -10001)).toEqual(dues);
    expect(ledger.specificContentSuggestion("Juniper Club", "会费 + NSF", 0)).toEqual(dues);
    expect(ledger.specificContentSuggestion("Juniper Club", "会费 + NSF")).toEqual(dues);
    expect(ledger.specificContentSuggestion("", "")).toBeNull();
  });

  const specificCases: [string, string, server.SpecificContentSuggestion | null][] = [
    ["Juniper Club", "club event", {
      category: "Entertainment", subcategory: "活动与社交",
      basis: "俱乐部活动归娱乐 · 活动与社交",
    }],
    ["Juniper Club", "club event swim lesson", null],
    ["Juniper Club", "club event 儿童 swim lesson", {
      category: "Kids & Education", subcategory: "课外班与私教",
      basis: "孩子教育支出归育儿教育 · 课外班与私教",
    }],
    ["Juniper Club", "Club Gear sweater", {
      category: "Shopping", subcategory: "儿童服饰",
      basis: "Club Gear 孩子衣服归购物 · 儿童服饰",
    }],
    ["Juniper Club", "Intersections", {
      category: "Dining", subcategory: "正餐", basis: "club restaurant 餐饮归餐饮",
    }],
    ["Juniper Club", "NSF", {
      category: "Utilities & Subs", subcategory: "银行手续费与罚金",
      basis: "银行退票费归账单与订阅 · 银行手续费与罚金",
    }],
  ];
  test.each(specificCases)("classifies specific content for %p / %p", (merchant, note, expected) => {
    expect(ledger.specificContentSuggestion(merchant, note)).toEqual(expected);
  });
});

describe("server-only rules", () => {
  test.each([
    ["Lantern SUPERMARKET", "晚餐", {
      category: "Groceries", subcategory: "", confidence: "high", basis: "按商户判断",
    }],
    ["Juniper Parking", "晚间停车", {
      category: "Transport", subcategory: "停车", confidence: "medium", basis: "按商户和内容判断",
    }],
    ["Juniper", "学校午餐 lunch program", {
      category: "Dining", subcategory: "孩子午餐", confidence: "high",
      basis: "school lunch provider 保持餐饮 · 孩子午餐",
    }],
    ["Juniper", "unclear", null],
    ["", "", null],
  ] satisfies [string, string, server.KeywordSuggestion | null][])("reports keyword confidence for %p / %p", (merchant, note, expected) => {
    expect(server.keywordCategorySuggestion(merchant, note)).toEqual(expected);
  });

  test("keeps a meal keyword in the note at low confidence", () => {
    expect(server.keywordCategorySuggestion("Juniper", "late dinner")).toEqual({
      category: "Dining", subcategory: "正餐", confidence: "low",
      basis: "只凭备注里的词猜测，把握不高，确认一下",
    });
    expect(server.keywordCategorySuggestion("Late Dinner", "")).toBeNull();
  });

  test("allows a blank subcategory and restricts the tax label to line items", () => {
    expect(server.isValidSubcategory("Groceries", "")).toBe(true);
    expect(server.isValidSubcategory("Groceries", "肉类")).toBe(true);
    expect(server.isValidSubcategory("Groceries", "税费")).toBe(false);
    expect(server.isValidLineItemSubcategory("Groceries", "税费")).toBe(true);
    expect(server.isValidLineItemSubcategory("Groceries", "正餐")).toBe(false);
  });

  test("distinguishes asset and debt account kinds", () => {
    expect(server.isAssetKind("cash")).toBe(true);
    expect(server.isAssetKind("investment")).toBe(true);
    expect(server.isAssetKind("credit_card")).toBe(false);
    expect(server.isAssetKind("liability")).toBe(false);
  });
});

describe("client-only rules", () => {
  test("leaves the parking fixture without a category suggestion", () => {
    expect(client.suggestExpenseCategory("Juniper Parking", "晚间停车")).toBeNull();
  });

  test.each([
    [" $1,234.5 ", 123450, 123450],
    ["-12.34", null, -1234],
    ["−12.34", null, -1234],
    ["-0.00", null, -0],
    ["0.00", 0, 0],
    ["CAD 12.34", null, null],
    ["12.34 USD", null, null],
    ["12.345", null, null],
    ["", null, null],
    ["+12.34", null, null],
  ] as const)("parses CAD input %p", (input, unsigned, signed) => {
    expect(client.parseDollarsToCents(input)).toBe(unsigned);
    expect(client.parseSignedDollarsToCents(input)).toBe(signed);
  });

  test.each([
    [123450, "$1,234.50", "1234.50"],
    [-123450, "−$1,234.50", "-1234.50"],
    [-0, "$0.00", "0.00"],
    [5, "$0.05", "0.05"],
  ] as const)("formats %p cents for CAD display and input", (cents, display, input) => {
    expect(client.fmtMoney(cents)).toBe(display);
    expect(client.centsToDollarInput(cents)).toBe(input);
  });

  test("shifts across year boundaries and into leap February", () => {
    expect(client.shiftMonth("2099-12", 1)).toBe("2100-01");
    expect(client.shiftMonth("2100-01", -1)).toBe("2099-12");
    expect(client.shiftMonth("2104-01", 1)).toBe("2104-02");
    expect(client.daysInMonth("2104-02")).toBe(29);
    expect(client.daysInMonth("2100-02")).toBe(28);
  });

  test("formats calendar and weekday labels", () => {
    expect(client.monthLabel("2104-02")).toBe("2104 年 2 月");
    expect(client.monthTitle("2104-02")).toBe("2104年2月");
    expect(client.monthShort("2104-02")).toBe("2月");
    expect(client.weekdayOf("2104-02-29")).toBe(5);
    expect(client.dayHeading("2104-02-29")).toBe("2月29日 周五");
  });

  test("computes the current day and month progress against a fixed local date", () => {
    setSystemTime(new Date(2104, 1, 15, 12));
    try {
      expect(client.currentMonth()).toBe("2104-02");
      expect(client.todayDate()).toBe("2104-02-15");
      expect(client.isCurrentMonth("2104-02")).toBe(true);
      expect(client.isCurrentMonth("2104-01")).toBe(false);
      expect(client.isToday("2104-02-15")).toBe(true);
      expect(client.isToday("2104-02-14")).toBe(false);
      expect(["2104-01", "2104-02", "2104-03"].map(client.daysElapsed)).toEqual([31, 15, 0]);
      expect(["2104-01", "2104-02", "2104-03"].map(client.daysRemainingExcludingToday)).toEqual([0, 14, 31]);
      expect(["2104-01", "2104-02", "2104-03"].map(client.monthTimeProgress)).toEqual([1, 15 / 29, 0]);
    } finally {
      setSystemTime();
    }
  });

  test("uses the display metadata for known and custom categories", () => {
    expect(client.categoryMeta("Housing")).toEqual({ zh: "居住", color: "#0A84FF", icon: "home" });
    expect(client.categoryMeta("Invented")).toEqual({ zh: "", color: "#8E8E93", icon: "tag" });
    expect(client.categoryLabel("Housing")).toBe("居住");
    expect(client.categoryLabel("Invented")).toBe("Invented");
  });

  test("distinguishes fixed bills from ordinary budgets at the thresholds", () => {
    expect(client.isFixedBudgetCategory("Housing")).toBe(true);
    expect(client.isFixedBudgetCategory("Dining")).toBe(false);
    expect([98, 99, 100, 101].map((spent) => client.isBudgetPaidOff("Housing", spent, 100)))
      .toEqual([false, true, true, false]);
    expect(client.isBudgetPaidOff("Dining", 100, 100)).toBe(false);
    expect(client.isBudgetPaidOff("Housing", 0, 0)).toBe(false);
    expect([74, 75, 98, 99, 100, 101].map((spent) => client.budgetBarColor(spent, 100, "Housing")))
      .toEqual(["var(--positive)", "var(--tertiary)", "var(--tertiary)", "var(--positive)", "var(--positive)", "var(--expense)"]);
    expect([74, 75, 100, 101].map((spent) => client.budgetBarColor(spent, 100, "Dining")))
      .toEqual(["var(--positive)", "var(--warn)", "var(--warn)", "var(--expense)"]);
    expect(client.budgetBarColor(100, 0)).toBe("var(--positive)");
  });

  test("uses a single item subcategory and falls back to the row for tax-only items", () => {
    const split = (subcategory: string, ...items: string[]) =>
      client.splitLabel({ subcategory, lineItems: items.map((label) => ({ subcategory: label })) });
    expect(split("正餐", "")).toBe("正餐");
    expect(split("正餐", "快餐", "快餐", "")).toBe("快餐");
    expect(split("正餐", "快餐", "税费")).toBe("");
    expect(split("正餐", "税费")).toBe("正餐");
    expect(split("", "税费")).toBe("税费");
  });

  test("formats only the quantity and unit price recorded on a line item", () => {
    const item: client.LineItem = { name: "tea", subcategory: "咖啡奶茶", amountCents: 700 };
    expect(client.lineItemMeta(item)).toBe("");
    expect(client.lineItemMeta({ ...item, quantity: 2 })).toBe("× 2");
    expect(client.lineItemMeta({ ...item, unitPriceCents: 0 })).toBe("单价 $0.00");
    expect(client.lineItemMeta({ ...item, quantity: 2, unitPriceCents: 350 })).toBe("× 2 · 单价 $3.50");
  });

  test("groups items in first-seen order and preserves signed subtotals", () => {
    const tea = { name: "tea", subcategory: "咖啡奶茶", amountCents: 235 };
    const tax = { name: "HST", subcategory: "税费", amountCents: 35 };
    const credit = { name: "credit", subcategory: "咖啡奶茶", amountCents: -25 };
    const unknown = { name: "unknown", subcategory: "", amountCents: 70 };

    expect(client.groupLineItems([tea, tax, credit, unknown])).toEqual([
      { subcategory: "咖啡奶茶", items: [tea, credit], subtotal: 210 },
      { subcategory: "税费", items: [tax], subtotal: 35 },
      { subcategory: "待细分", items: [unknown], subtotal: 70 },
    ]);
    expect(client.groupLineItems([])).toEqual([]);
  });

  const purchase: client.RefundPairTx = {
    id: 1,
    type: "expense",
    amountCents: 735,
    merchant: "  Juniper Studio ",
    category: "Shopping",
    subcategory: "衣物",
    date: "2104-01-01",
    note: "",
  };
  const refund: client.RefundPairTx = {
    ...purchase,
    id: 2,
    amountCents: -735,
    merchant: "juniper studio",
    date: "2104-03-03",
    note: "退款 refund",
  };

  test("pairs an equal refund 62 days later across leap February", () => {
    expect(client.findRefundPairs([refund, purchase])).toEqual({
      pairs: [{ key: "refund-1-2", positive: purchase, negative: refund }],
      pairedIds: new Set([1, 2]),
    });
  });

  test("leaves the same refund unpaired 63 days later", () => {
    expect(client.findRefundPairs([{ ...refund, date: "2104-03-04" }, purchase])).toEqual({
      pairs: [],
      pairedIds: new Set(),
    });
  });

  test("pairs an unmarked refund by a shared distinctive Latin token", () => {
    const original = { ...purchase, merchant: "Club", note: "JUNIPER registration" };
    const offset = { ...refund, merchant: "Club", note: "juniper adjustment" };
    expect(client.findRefundPairs([original, offset])).toEqual({
      pairs: [{ key: "refund-1-2", positive: original, negative: offset }],
      pairedIds: new Set([1, 2]),
    });
  });

  test.each(["club", "member", "charge", "会员课程", "gym"])(
    "leaves an unmarked refund unpaired when it only shares %p",
    (token) => {
      const original = { ...purchase, merchant: token };
      const offset = { ...refund, merchant: token, note: "" };
      expect(client.findRefundPairs([original, offset])).toEqual({ pairs: [], pairedIds: new Set() });
    },
  );

  test("pairs the nearest eligible purchase first and only uses each purchase once", () => {
    const nearer = { ...purchase, id: 3, date: "2104-03-02" };
    const secondRefund = { ...refund, id: 4 };
    const thirdRefund = { ...refund, id: 5 };
    expect(client.findRefundPairs([purchase, nearer, refund, secondRefund, thirdRefund])).toEqual({
      pairs: [
        { key: "refund-3-2", positive: nearer, negative: refund },
        { key: "refund-1-4", positive: purchase, negative: secondRefund },
      ],
      pairedIds: new Set([3, 2, 1, 4]),
    });
  });

  const incompatibleRefunds: [string, Partial<client.RefundPairTx>, Partial<client.RefundPairTx>][] = [
    ["positive type", { type: "income" }, {}],
    ["negative type", {}, { type: "transfer" }],
    ["category", {}, { category: "Dining" }],
    ["subcategory", {}, { subcategory: "运动户外" }],
    ["amount", {}, { amountCents: -734 }],
    ["merchant", {}, { merchant: "Lantern Studio" }],
  ];
  test.each(incompatibleRefunds)("leaves an explicit refund unpaired on %s mismatch", (_label, original, offset) => {
    expect(client.findRefundPairs([{ ...purchase, ...original }, { ...refund, ...offset }])).toEqual({
      pairs: [], pairedIds: new Set(),
    });
  });
});

test("pins the normalizeRefundAmount source with LF line endings", async () => {
  const path = new URL("../../../server/src/actions.ts", import.meta.url);
  const input = createReadStream(path, { encoding: "utf8" });
  const lines = createInterface({ input, crlfDelay: Infinity });
  const section: string[] = [];

  try {
    for await (const line of lines) {
      if (section.length === 0 && !line.startsWith("function normalizeRefundAmount(")) continue;
      section.push(line);
      if (line === "}") break;
    }
  } finally {
    lines.close();
    input.destroy();
  }

  expect(section.at(-1)).toBe("}");
  const digest = createHash("sha256").update(section.join("\n")).digest("hex");
  expect(digest).toBe("a118106845bc7239809d490af4222141e6856da56399284ffb09dbcc8541298f");
});
