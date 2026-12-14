import type { TxType } from "./constants";
import type { LineItem } from "./ledger";

export function normalizeRefundAmount(args: {
  type: TxType;
  amountCents: number;
  lineItems: LineItem[];
  isRefund?: boolean;
  refund?: boolean;
}): { amountCents: number; lineItems: LineItem[] } {
  const refundFlag = args.isRefund === true || args.refund === true;
  if (args.amountCents === 0) {
    throw new Error("Amount must not be zero");
  }
  if (refundFlag && args.type !== "expense") {
    throw new Error("A refund offset must be an expense, not income or a transfer");
  }
  if (args.amountCents < 0 && args.type !== "expense") {
    throw new Error("Only an expense can be negative (a refund offset)");
  }
  if (args.type !== "expense" || (!refundFlag && args.amountCents > 0)) {
    return { amountCents: args.amountCents, lineItems: args.lineItems };
  }
  const amountCents = -Math.abs(args.amountCents);
  const itemsSum = args.lineItems.reduce((s, i) => s + i.amountCents, 0);
  let lineItems = args.lineItems;
  if (
    lineItems.length > 0 &&
    (itemsSum === Math.abs(amountCents) ||
      (refundFlag && lineItems.every((i) => i.amountCents >= 0)))
  ) {
    lineItems = lineItems.map((i) => ({
      ...i,
      amountCents: -Math.abs(i.amountCents),
    }));
  }
  return { amountCents, lineItems };
}
