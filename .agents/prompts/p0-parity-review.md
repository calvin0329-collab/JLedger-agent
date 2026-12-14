You are gemini:reviewer (gemini-4-carbon-high/high), the independent cross-family reviewer for task p0-parity, review 1. You are READ-ONLY: do not modify files or run shell commands, Git or tests.

Spec: docs/ios-plan.md P0, inline below. Changed files: packages/core/tests/muse-contract.test.ts.

Scope: Characterize current unchanged Muse pure client/server rules before P0 extraction with synthetic data. Guard private refund source without importing or running actions. Refund execution parity is a later task. Use only this prompt. No tools.
- Review 1: the full change for this task.
- Review 2+: ONLY the FAIL items from the previous review and the lines changed to fix them. Do not raise new minor issues outside that scope.

## Coordinator already verified (do not redo)
Bun 1.3.11 on original code 63 pass 0 fail 100 assertions. Mutation of signed -0 expectation in scratch fails. No protected changes. Original findRefundPairs permits distances up to 62 UTC days, normalizeRefundAmount is a top-level function ending at first unindented closing brace.

## Diff
diff --git a/packages/core/tests/muse-contract.test.ts b/packages/core/tests/muse-contract.test.ts
new file mode 100644
index 0000000..80ffaf4
--- /dev/null
+++ b/packages/core/tests/muse-contract.test.ts
@@ -0,0 +1,209 @@
+import { describe, expect, test } from "bun:test";
+import { createHash } from "node:crypto";
+import { createReadStream } from "node:fs";
+import { createInterface } from "node:readline";
+import * as client from "../../../client/src/lib";
+import * as server from "../../../server/src/constants";
+
+describe.each([
+  ["server constants", server],
+  ["client lib", client],
+] as const)("%s", (_name, ledger) => {
+  test("returns the ordered taxonomy for each transaction type", () => {
+    expect(ledger.categoriesForType("expense")).toEqual([
+      "Housing", "Groceries", "Dining", "酒水", "Transport", "Utilities & Subs",
+      "Shopping", "Health", "Travel", "Entertainment", "Kids & Education",
+      "Uncategorized",
+    ]);
+    expect(ledger.categoriesForType("income")).toEqual(["Salary", "Other Income"]);
+    expect(ledger.categoriesForType("transfer")).toEqual(["Internal Transfer"]);
+    expect(ledger.subcategoriesForCategory("Invented")).toEqual([]);
+  });
+
+  test.each([
+    ["  Lantern SUPERMARKET ", "买菜做 lunch", "Groceries"],
+    ["Juniper Coffee", "食材", "Dining"],
+    ["Juniper", "late dinner", "Dining"],
+    ["Juniper", "红酒 dinner", "酒水"],
+    ["Juniper", "学校午餐 lunch program", "Dining"],
+    ["  ", "", null],
+    ["Juniper", "unmarked", null],
+  ] as const)("suggests an expense category for %p / %p", (merchant, note, expected) => {
+    expect(ledger.suggestExpenseCategory(merchant, note)).toBe(expected);
+  });
+
+  test.each([
+    ["Dining", "Juniper", "学校午餐 lunch program", "孩子午餐"],
+    ["Kids & Education", "Juniper", "儿童 swim lesson", "课外班与私教"],
+    ["Dining", "", "", ""],
+    ["Invented", "Juniper Coffee", "晚餐", ""],
+  ] as const)("suggests a subcategory in %s for %p / %p", (category, merchant, note, expected) => {
+    expect(ledger.suggestSubcategory(category, merchant, note)).toBe(expected);
+  });
+
+  test.each([
+    ["  sweet fries 薯条  ", "Dining", "小吃甜点"],
+    ["冻品 frozen cookie", "Groceries", "冷冻食品"],
+    [" HST ", "Invented", "税费"],
+    [" ", "Dining", ""],
+    ["unmarked", "Groceries", ""],
+  ] as const)("classifies item %p for %s", (name, category, expected) => {
+    expect(ledger.classifyLineItem(name, category)).toBe(expected);
+  });
+
+  test("uses the absolute amount for combined dues and bank fees", () => {
+    expect(ledger.specificContentSuggestion("Juniper Club", "会费 + NSF", -10000)).toEqual({
+      category: "Utilities & Subs",
+      subcategory: "银行手续费与罚金",
+      basis: "银行退票费单独归账单与订阅 · 银行手续费与罚金",
+    });
+    const dues = {
+      category: "Entertainment",
+      subcategory: "俱乐部会费",
+      basis: "俱乐部会费归娱乐 · 俱乐部会费",
+    };
+    expect(ledger.specificContentSuggestion("Juniper Club", "会费 + NSF", -10001)).toEqual(dues);
+    expect(ledger.specificContentSuggestion("Juniper Club", "会费 + NSF", 0)).toEqual(dues);
+    expect(ledger.specificContentSuggestion("Juniper Club", "会费 + NSF")).toEqual(dues);
+    expect(ledger.specificContentSuggestion("", "")).toBeNull();
+  });
+});
+
+describe("server-only rules", () => {
+  test.each([
+    ["Lantern SUPERMARKET", "晚餐", {
+      category: "Groceries", subcategory: "", confidence: "high", basis: "按商户判断",
+    }],
+    ["Juniper Parking", "晚间停车", {
+      category: "Transport", subcategory: "停车", confidence: "medium", basis: "按商户和内容判断",
+    }],
+    ["Juniper", "late dinner", {
+      category: "Dining", subcategory: "正餐", confidence: "low",
+      basis: "只凭备注里的词猜测，把握不高，确认一下",
+    }],
+    ["Juniper", "学校午餐 lunch program", {
+      category: "Dining", subcategory: "孩子午餐", confidence: "high",
+      basis: "school lunch provider 保持餐饮 · 孩子午餐",
+    }],
+    ["Juniper", "unclear", null],
+    ["", "", null],
+  ] as const)("reports keyword confidence for %p / %p", (merchant, note, expected) => {
+    expect(server.keywordCategorySuggestion(merchant, note)).toEqual(expected);
+  });
+
+  test("allows a blank subcategory and restricts the tax label to line items", () => {
+    expect(server.isValidSubcategory("Groceries", "")).toBe(true);
+    expect(server.isValidSubcategory("Groceries", "税费")).toBe(false);
+    expect(server.isValidLineItemSubcategory("Groceries", "税费")).toBe(true);
+    expect(server.isValidLineItemSubcategory("Groceries", "正餐")).toBe(false);
+  });
+});
+
+describe("client-only rules", () => {
+  test("leaves the parking fixture without a category suggestion", () => {
+    expect(client.suggestExpenseCategory("Juniper Parking", "晚间停车")).toBeNull();
+  });
+
+  test.each([
+    [" $1,234.5 ", 123450, 123450],
+    ["-12.34", null, -1234],
+    ["−12.34", null, -1234],
+    ["-0.00", null, -0],
+    ["0.00", 0, 0],
+    ["CAD 12.34", null, null],
+    ["12.34 USD", null, null],
+    ["12.345", null, null],
+    ["", null, null],
+    ["+12.34", null, null],
+  ] as const)("parses CAD input %p", (input, unsigned, signed) => {
+    expect(client.parseDollarsToCents(input)).toBe(unsigned);
+    expect(client.parseSignedDollarsToCents(input)).toBe(signed);
+  });
+
+  test.each([
+    [123450, "$1,234.50", "1234.50"],
+    [-123450, "−$1,234.50", "-1234.50"],
+    [-0, "$0.00", "0.00"],
+    [5, "$0.05", "0.05"],
+  ] as const)("formats %p cents for CAD display and input", (cents, display, input) => {
+    expect(client.fmtMoney(cents)).toBe(display);
+    expect(client.centsToDollarInput(cents)).toBe(input);
+  });
+
+  test("shifts across year boundaries and into leap February", () => {
+    expect(client.shiftMonth("2099-12", 1)).toBe("2100-01");
+    expect(client.shiftMonth("2100-01", -1)).toBe("2099-12");
+    expect(client.shiftMonth("2104-01", 1)).toBe("2104-02");
+    expect(client.daysInMonth("2104-02")).toBe(29);
+    expect(client.daysInMonth("2100-02")).toBe(28);
+  });
+
+  test("groups items in first-seen order and preserves signed subtotals", () => {
+    const tea = { name: "tea", subcategory: "咖啡奶茶", amountCents: 235 };
+    const tax = { name: "HST", subcategory: "税费", amountCents: 35 };
+    const credit = { name: "credit", subcategory: "咖啡奶茶", amountCents: -25 };
+    const unknown = { name: "unknown", subcategory: "", amountCents: 70 };
+
+    expect(client.groupLineItems([tea, tax, credit, unknown])).toEqual([
+      { subcategory: "咖啡奶茶", items: [tea, credit], subtotal: 210 },
+      { subcategory: "税费", items: [tax], subtotal: 35 },
+      { subcategory: "待细分", items: [unknown], subtotal: 70 },
+    ]);
+    expect(client.groupLineItems([])).toEqual([]);
+  });
+
+  const purchase: client.RefundPairTx = {
+    id: 1,
+    type: "expense",
+    amountCents: 735,
+    merchant: "  Juniper Studio ",
+    category: "Shopping",
+    subcategory: "衣物",
+    date: "2104-01-01",
+    note: "",
+  };
+  const refund: client.RefundPairTx = {
+    ...purchase,
+    id: 2,
+    amountCents: -735,
+    merchant: "juniper studio",
+    date: "2104-03-03",
+    note: "退款 refund",
+  };
+
+  test("pairs an equal refund 62 days later across leap February", () => {
+    expect(client.findRefundPairs([refund, purchase])).toEqual({
+      pairs: [{ key: "refund-1-2", positive: purchase, negative: refund }],
+      pairedIds: new Set([1, 2]),
+    });
+  });
+
+  test("leaves the same refund unpaired 63 days later", () => {
+    expect(client.findRefundPairs([{ ...refund, date: "2104-03-04" }, purchase])).toEqual({
+      pairs: [],
+      pairedIds: new Set(),
+    });
+  });
+});
+
+test("pins the normalizeRefundAmount source with LF line endings", async () => {
+  const path = new URL("../../../server/src/actions.ts", import.meta.url);
+  const input = createReadStream(path, { encoding: "utf8" });
+  const lines = createInterface({ input, crlfDelay: Infinity });
+  const section: string[] = [];
+
+  try {
+    for await (const line of lines) {
+      if (section.length === 0 && !line.startsWith("function normalizeRefundAmount(")) continue;
+      section.push(line);
+      if (line === "}") break;
+    }
+  } finally {
+    lines.close();
+    input.destroy();
+  }
+
+  expect(section.at(-1)).toBe("}");
+  const digest = createHash("sha256").update(section.join("\n")).digest("hex");
+  expect(digest).toBe("a118106845bc7239809d490af4222141e6856da56399284ffb09dbcc8541298f");
+});
(Read the files above for context if needed; do not search the whole repository.)

## Checkpoints
1. Does this actually freeze both modules and realistic boundary behavior? 2. Any live data, execution or determinism hazard? 3. Is the scoped source guard valid for CRLF and LF?

## Reply (English, ≤ 180 words), EXACTLY this format (pasted into .agents/REVIEWS.md)

## p0-parity - review 1 - gemini:reviewer (gemini-4-carbon-high/high) - <date>
VERDICT: PASS | FAIL | BLOCKED
| # | Severity (critical/major/minor) | File:line | Defect | Fix |
|---|---|---|---|---|
Categories: <comma list from boundary, test, compat, infra, spec>

PASS = no critical/major defect (minor-only may PASS with notes). Real defects only, no style nits. BLOCKED = missing evidence or an external dependency; say what is missing.
