import {
  centsToDollarInput,
  parseSignedDollarsToCents,
  type LineItem,
} from "../core";

export interface DraftLineItem {
  name: string;
  subcategory: string;
  amountText: string;
  quantity?: number;
  unitPriceCents?: number;
}

/**
 * Converts persisted LineItems into editable UI drafts while preserving
 * optional quantity and unitPriceCents metadata across edits.
 */
export function toDraftLineItems(items: readonly LineItem[]): DraftLineItem[] {
  return items.map((item) => ({
    name: item.name,
    subcategory: item.subcategory,
    amountText: centsToDollarInput(item.amountCents),
    ...(item.quantity !== undefined ? { quantity: item.quantity } : {}),
    ...(item.unitPriceCents !== undefined
      ? { unitPriceCents: item.unitPriceCents }
      : {}),
  }));
}

export function parseDraftLineItems(drafts: readonly DraftLineItem[]):
  | { ok: true; items: LineItem[]; sum: number }
  | { ok: false; items: LineItem[]; sum: number } {
  if (drafts.length === 0) {
    return { ok: true, items: [], sum: 0 };
  }
  const items: LineItem[] = [];
  for (const draft of drafts) {
    const name = draft.name.trim();
    const amountCents = parseSignedDollarsToCents(draft.amountText);
    if (!name || amountCents === null) {
      return { ok: false, items: [], sum: 0 };
    }
    items.push({
      name,
      subcategory: draft.subcategory,
      amountCents,
      ...(draft.quantity !== undefined ? { quantity: draft.quantity } : {}),
      ...(draft.unitPriceCents !== undefined
        ? { unitPriceCents: draft.unitPriceCents }
        : {}),
    });
  }
  const sum = items.reduce((acc, item) => acc + item.amountCents, 0);
  return { ok: true, items, sum };
}
