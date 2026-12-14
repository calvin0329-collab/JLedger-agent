import { expect, test } from "bun:test";
import * as core from "../src";

test("matches the Muse constants mirror with LF line endings", async () => {
  const canonical = Bun.file(new URL("../src/constants.ts", import.meta.url));
  const mirror = Bun.file(new URL("../../../server/src/constants.ts", import.meta.url));

  expect((await canonical.text()).replaceAll("\r\n", "\n")).toBe(
    (await mirror.text()).replaceAll("\r\n", "\n"),
  );
});

test("copies the Muse refund normalizer exactly apart from export and CRLF", async () => {
  const actions = Bun.file(new URL("../../../server/src/actions.ts", import.meta.url));
  const refund = Bun.file(new URL("../src/refund.ts", import.meta.url));
  const declaration = /^(?:export )?function normalizeRefundAmount\([\s\S]*?^}$/m;
  const original = (await actions.text()).replaceAll("\r\n", "\n").match(declaration)?.[0];
  const copied = (await refund.text()).replaceAll("\r\n", "\n").match(declaration)?.[0];

  expect(original).toBeDefined();
  expect(copied?.replace(/^export /, "")).toBe(original);
});

const item = { name: "Tea", subcategory: "咖啡奶茶", amountCents: 500, quantity: 2, unitPriceCents: 250 };
const tax = { name: "Tax", subcategory: "税费", amountCents: 65 };
const discount = { name: "Discount", subcategory: "", amountCents: -55 };

test.each(["expense", "income", "transfer"] as const)(
  "keeps a positive %s and its line items with both flags false",
  (type) => {
    const lineItems = [item, tax];
    const result = core.normalizeRefundAmount({ type, amountCents: 565, lineItems, isRefund: false, refund: false });

    expect(result.amountCents).toBe(565);
    expect(result.lineItems).toBe(lineItems);
  },
);

test.each([{ isRefund: true, refund: false }, { isRefund: false, refund: true }])(
  "recognizes either refund flag (%p) even when the other is false",
  (flags) => {
    const lineItems = [item, tax];
    const result = core.normalizeRefundAmount({ type: "expense", amountCents: 565, lineItems, ...flags });

    expect(result).toEqual({
      amountCents: -565,
      lineItems: [{ ...item, amountCents: -500 }, { ...tax, amountCents: -65 }],
    });
    expect(lineItems.map((line) => line.amountCents)).toEqual([500, 65]);
  },
);

test("uses positive line magnitudes that sum to an unflagged negative expense", () => {
  const result = core.normalizeRefundAmount({ type: "expense", amountCents: -565, lineItems: [item, tax] });

  expect(result.amountCents).toBe(-565);
  expect(result.lineItems.map((line) => line.amountCents)).toEqual([-500, -65]);
});

test("preserves already signed refund lines, including a mixed-sign receipt", () => {
  const lineItems = [{ ...item, amountCents: -500 }, tax];
  const result = core.normalizeRefundAmount({ type: "expense", amountCents: -435, lineItems, refund: true });

  expect(result.amountCents).toBe(-435);
  expect(result.lineItems).toBe(lineItems);
});

test("uses absolute line magnitudes when mixed signs sum to the refund magnitude", () => {
  const result = core.normalizeRefundAmount({ type: "expense", amountCents: -445, lineItems: [item, discount] });

  expect(result.lineItems.map((line) => line.amountCents)).toEqual([-500, -55]);
});

test("uses nonnegative line magnitudes for a flagged refund even when the sum differs", () => {
  const lineItems = [item, { ...tax, amountCents: 0 }];
  const result = core.normalizeRefundAmount({ type: "expense", amountCents: 565, lineItems, isRefund: true });

  expect(result.amountCents).toBe(-565);
  expect(result.lineItems.map((line) => line.amountCents)).toEqual([-500, -0]);
});

test("keeps unmatched positive lines for an unflagged negative expense", () => {
  const lineItems = [item];
  const result = core.normalizeRefundAmount({ type: "expense", amountCents: -565, lineItems });

  expect(result.amountCents).toBe(-565);
  expect(result.lineItems).toBe(lineItems);
});

test("normalizes a flagged expense with no line items", () => {
  const lineItems: core.LineItem[] = [];
  const result = core.normalizeRefundAmount({ type: "expense", amountCents: 565, lineItems, refund: true });

  expect(result.amountCents).toBe(-565);
  expect(result.lineItems).toBe(lineItems);
});

test.each([0, -0])("rejects a zero amount (%p) before checking the refund type", (amountCents) => {
  expect(() => core.normalizeRefundAmount({ type: "income", amountCents, lineItems: [], isRefund: true }))
    .toThrow("Amount must not be zero");
});

test.each(["income", "transfer"] as const)("rejects a flagged positive %s", (type) => {
  expect(() => core.normalizeRefundAmount({ type, amountCents: 565, lineItems: [], refund: true }))
    .toThrow("A refund offset must be an expense, not income or a transfer");
});

test.each(["income", "transfer"] as const)("rejects an unflagged negative %s", (type) => {
  expect(() => core.normalizeRefundAmount({ type, amountCents: -565, lineItems: [] }))
    .toThrow("Only an expense can be negative (a refund offset)");
});
