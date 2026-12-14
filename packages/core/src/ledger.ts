import { TAX_SUBCATEGORY, type AccountKind } from "./constants";

export type LineItem = {
  name: string;
  subcategory: string;
  quantity?: number;
  unitPriceCents?: number;
  amountCents: number;
};

export const ACCOUNT_KIND_LABELS: Record<AccountKind, string> = {
  cash: "现金",
  investment: "投资",
  credit_card: "信用卡",
  liability: "负债",
};

/** "$1,234.56" from integer cents; sign shown when negative. */
export function fmtMoney(cents: number): string {
  const sign = cents < 0 ? "−" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rest = abs % 100;
  return `${sign}$${dollars.toLocaleString("en-CA")}.${String(rest).padStart(2, "0")}`;
}

/** Parse a user-typed dollar string ("133", "59.23") into cents, or null. */
export function parseDollarsToCents(text: string): number | null {
  const t = text.trim().replace(/[$,]/g, "");
  if (!t) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  const [whole = "0", frac = ""] = t.split(".");
  return Number.parseInt(whole, 10) * 100 + Number.parseInt(frac.padEnd(2, "0") || "0", 10);
}

/** Signed variant for refund offsets: "-608", "−608.00" → -60800. */
export function parseSignedDollarsToCents(text: string): number | null {
  const t = text.trim().replace(/−/g, "-");
  if (!t) return null;
  const negative = t.startsWith("-");
  const cents = parseDollarsToCents(negative ? t.slice(1) : t);
  if (cents === null) return null;
  return negative ? -cents : cents;
}

export function centsToDollarInput(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function currentMonth(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function todayDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function shiftMonth(month: string, delta: number): string {
  const [y = 1970, m = 1] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(month: string): string {
  const [y = "", m = ""] = month.split("-");
  return `${y} 年 ${Number.parseInt(m, 10)} 月`;
}

/** Days elapsed in the month counting today when it is the current month. */
export function daysElapsed(month: string): number {
  const now = new Date();
  const [y = 1970, m = 1] = month.split("-").map(Number);
  const daysIn = new Date(y, m, 0).getDate();
  if (now.getFullYear() === y && now.getMonth() + 1 === m) return now.getDate();
  if (new Date(y, m - 1, 1) > now) return 0;
  return daysIn;
}

export function daysInMonth(month: string): number {
  const [y = 1970, m = 1] = month.split("-").map(Number);
  return new Date(y, m, 0).getDate();
}

export function weekdayOf(dateStr: string): number {
  const [y = 1970, m = 1, d = 1] = dateStr.split("-").map(Number);
  return new Date(y, m - 1, d).getDay();
}

export const WEEKDAY_LABELS = ["日", "一", "二", "三", "四", "五", "六"];

// ---------- category display metadata (redesign spec §2) ----------
//
// The taxonomy itself is unchanged (the lists above are the source of
// truth); this only adds the Chinese display name, icon-tile color, and
// lucide icon name used by the new UI.

export type CategoryMeta = { zh: string; color: string; icon: string };

export const CATEGORY_META: Record<string, CategoryMeta> = {
  // Neon palette (P1-8): one iOS system-color set shared by icons,
  // bars and the heatmap. Icon tiles use the color at 18% opacity.
  Housing: { zh: "居住", color: "#0A84FF", icon: "home" },
  Groceries: { zh: "买菜", color: "#34C759", icon: "cart" },
  Dining: { zh: "餐饮", color: "#FF9F0A", icon: "utensils" },
  "酒水": { zh: "酒水", color: "#AC8E68", icon: "wine" },
  Transport: { zh: "交通", color: "#64D2FF", icon: "car" },
  "Utilities & Subs": { zh: "账单与订阅", color: "#5AC8FA", icon: "zap" },
  Shopping: { zh: "购物", color: "#BF5AF2", icon: "bag" },
  Health: { zh: "医疗", color: "#FF6961", icon: "pill" },
  Travel: { zh: "旅行", color: "#00C7BE", icon: "plane" },
  Entertainment: { zh: "娱乐", color: "#FF375F", icon: "clapper" },
  "Kids & Education": {
    zh: "育儿教育",
    color: "#5E5CE6",
    icon: "graduation",
  },
  "人情往来": { zh: "人情往来", color: "#FFD60A", icon: "gift" },
  "生意支出": { zh: "生意支出", color: "#0A84FF", icon: "briefcase" },
  "其他": { zh: "其他", color: "#8E8E93", icon: "tag" },
  Uncategorized: { zh: "未分类", color: "#8E8E93", icon: "tag" },
  Salary: { zh: "工资", color: "#30D158", icon: "briefcase" },
  "Other Income": { zh: "其他收入", color: "#FFD60A", icon: "coins" },
  "Internal Transfer": { zh: "转账", color: "#8E8E93", icon: "repeat" },
};

export function categoryMeta(category: string): CategoryMeta {
  return (
    CATEGORY_META[category] ?? { zh: "", color: "#8E8E93", icon: "tag" }
  );
}

/** Pure-Chinese display name (买菜 / 账单与订阅 / 育儿教育 …). The
 * canonical English key stays in the data and remains a search alias
 * server-side; it never shows in the UI. User-created categories show
 * their own name as-is. */
export function categoryLabel(category: string): string {
  const meta = categoryMeta(category);
  if (meta.zh) return meta.zh;
  return category;
}

/** "2026-12" → "2026年12月" */
export function monthTitle(month: string): string {
  const [y = "", m = ""] = month.split("-");
  return `${y}年${Number.parseInt(m, 10)}月`;
}

/** "2026-12" → "12月" */
export function monthShort(month: string): string {
  const [, m = ""] = month.split("-");
  return `${Number.parseInt(m, 10)}月`;
}

/** Days left in the month NOT counting today (spec §5.7 denominator).
 * Past months: 0. Future months: the whole month. */
export function daysRemainingExcludingToday(month: string): number {
  const now = new Date();
  const [y = 1970, m = 1] = month.split("-").map(Number);
  const total = new Date(y, m, 0).getDate();
  if (now.getFullYear() === y && now.getMonth() + 1 === m) {
    return total - now.getDate();
  }
  if (new Date(y, m - 1, 1) > now) return total;
  return 0;
}

/** Categories whose cap is a fixed bill paid in one go (rent/mortgage,
 * utilities & subscriptions, kids' tuition & lessons). Reaching the
 * cap there means "paid", not "about to overspend", so the bar never
 * turns orange for them — only a real overspend is red. */
export const FIXED_BUDGET_CATEGORIES: ReadonlySet<string> = new Set([
  "Housing",
  "Utilities & Subs",
  "Kids & Education",
]);

export function isFixedBudgetCategory(category: string): boolean {
  return FIXED_BUDGET_CATEGORIES.has(category);
}

/** True when a fixed category has essentially reached its cap without
 * exceeding it — the bill is paid off for the month. */
export function isBudgetPaidOff(
  category: string,
  spentCents: number,
  limitCents: number,
): boolean {
  return (
    isFixedBudgetCategory(category) &&
    limitCents > 0 &&
    spentCents <= limitCents &&
    spentCents >= limitCents * 0.99
  );
}

/** Budget health color: <75% green, 75–100% orange, >100% red — except
 * fixed-bill categories (see above), which go neutral grey as they
 * approach the cap and green once paid off; only overspend is red.
 * Shared by the budget page, overview bars, drill-down and the ring. */
export function budgetBarColor(
  spentCents: number,
  limitCents: number,
  category?: string,
): string {
  if (limitCents <= 0) return "var(--positive)";
  const ratio = spentCents / limitCents;
  if (ratio > 1) return "var(--expense)";
  if (category && isFixedBudgetCategory(category)) {
    if (ratio >= 0.99) return "var(--positive)";
    if (ratio >= 0.75) return "var(--tertiary)";
    return "var(--positive)";
  }
  if (ratio >= 0.75) return "var(--warn)";
  return "var(--positive)";
}

/** True only for the calendar month containing today — time-progress
 * ticks/dots render only then (a past month has no "today" on it). */
export function isCurrentMonth(month: string): boolean {
  return month === currentMonth();
}

/** Fraction of the month already elapsed (today included), 0–1 —
 * the white time-progress tick on budget bars and the ring dot. */
export function monthTimeProgress(month: string): number {
  const total = daysInMonth(month);
  if (total <= 0) return 0;
  return Math.max(0, Math.min(1, daysElapsed(month) / total));
}

type SplitTx = {
  subcategory: string;
  lineItems: readonly { subcategory: string }[];
};

/** How a transaction's subcategory reads in list subtitles:
 * several distinct line-item subcategories → "" (the list shows the
 * category alone; the split itself is visible in the grouped detail);
 * one → that subcategory; none → the row subcategory or "". */
export function splitLabel(tx: SplitTx): string {
  const distinct = [
    ...new Set(
      tx.lineItems.map((i) => i.subcategory).filter((s) => s !== ""),
    ),
  ];
  if (distinct.length >= 2) return "";
  if (distinct.length === 1) {
    const only = distinct[0] ?? "";
    if (only !== TAX_SUBCATEGORY) return only;
    return tx.subcategory || only;
  }
  return tx.subcategory;
}

export type LineItemGroup = {
  subcategory: string;
  items: LineItem[];
  subtotal: number;
};

/** Line items grouped by subcategory in first-appearance order (the
 * 税费 items form their own group like any other), each group carrying
 * its subtotal — the shape the transaction detail renders: a group
 * subtitle, then the things bought under it. Items without a
 * subcategory group under 待细分. */
export function groupLineItems(items: readonly LineItem[]): LineItemGroup[] {
  const order: string[] = [];
  const map = new Map<string, LineItem[]>();
  for (const item of items) {
    const key = item.subcategory || "待细分";
    if (!map.has(key)) {
      map.set(key, []);
      order.push(key);
    }
    map.get(key)?.push(item);
  }
  return order.map((subcategory) => {
    const groupItems = map.get(subcategory) ?? [];
    return {
      subcategory,
      items: groupItems,
      subtotal: groupItems.reduce((s, i) => s + i.amountCents, 0),
    };
  });
}

/** "× 2 · 单价 $3.50" style meta for one line item; "" when the receipt
 * recorded neither a quantity nor a unit price. */
export function lineItemMeta(item: LineItem): string {
  const parts: string[] = [];
  if (item.quantity !== undefined) parts.push(`× ${item.quantity}`);
  if (item.unitPriceCents !== undefined)
    parts.push(`单价 ${fmtMoney(item.unitPriceCents)}`);
  return parts.join(" · ");
}

/** "12月11日 周五" style group heading for a YYYY-MM-DD date. */
export function dayHeading(dateStr: string): string {
  const [y = 1970, m = 1, d = 1] = dateStr.split("-").map(Number);
  const wd = WEEKDAY_LABELS[new Date(y, m - 1, d).getDay()] ?? "";
  return `${m}月${d}日 周${wd}`;
}

export function isToday(dateStr: string): boolean {
  return dateStr === todayDate();
}

// ---------- refund offset pairs ----------
//
// A refund is a negative expense in the same category/subcategory as
// the original purchase, never income. When the two legs are both in
// view they form a pair the UI can fold/grey as
// 「已全额退款 · 净额 $0」 while keeping both original rows reachable.

export type RefundPairTx = {
  id: number;
  type: string;
  amountCents: number;
  merchant: string;
  category: string;
  subcategory: string;
  date: string;
  note: string;
};

export type RefundPair<T extends RefundPairTx> = {
  key: string;
  positive: T;
  negative: T;
};

function dateDistanceDays(a: string, b: string): number {
  const [ay = 1970, am = 1, ad = 1] = a.split("-").map(Number);
  const [by = 1970, bm = 1, bd = 1] = b.split("-").map(Number);
  return Math.abs(
    Math.round(
      (Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / 86400000,
    ),
  );
}

export function findRefundPairs<T extends RefundPairTx>(
  items: readonly T[],
): { pairs: RefundPair<T>[]; pairedIds: Set<number> } {
  const positives = items.filter(
    (t) => t.type === "expense" && t.amountCents > 0,
  );
  const negatives = items.filter(
    (t) => t.type === "expense" && t.amountCents < 0,
  );
  const usedPositiveIds = new Set<number>();
  const pairs: RefundPair<T>[] = [];

  for (const negative of negatives) {
    const refundSignal = /退款|冲销|refund|reversal|credit memo/i.test(
      negative.note,
    );
    const candidates = positives
      .filter((positive) => {
        if (usedPositiveIds.has(positive.id)) return false;
        if (positive.amountCents !== -negative.amountCents) return false;
        if (
          positive.merchant.trim().toLowerCase() !==
          negative.merchant.trim().toLowerCase()
        ) {
          return false;
        }
        if (positive.category !== negative.category) return false;
        if (positive.subcategory !== negative.subcategory) return false;
        if (dateDistanceDays(positive.date, negative.date) > 62) return false;
        if (refundSignal) return true;
        // Without an explicit refund word, require a shared distinctive
        // latin token (e.g. Aquakids) so equal amounts do not fold by
        // coincidence.
        const tokens = (text: string) =>
          new Set(
            text
              .toLowerCase()
              .split(/[^a-z0-9]+/)
              .filter(
                (w) =>
                  w.length >= 4 &&
                  !["club", "club", "member", "charge"].includes(w),
              ),
          );
        const positiveTokens = tokens(`${positive.merchant} ${positive.note}`);
        const negativeTokens = tokens(`${negative.merchant} ${negative.note}`);
        return [...negativeTokens].some((w) => positiveTokens.has(w));
      })
      .sort(
        (a, b) =>
          dateDistanceDays(a.date, negative.date) -
          dateDistanceDays(b.date, negative.date),
      );
    const positive = candidates[0];
    if (!positive) continue;
    usedPositiveIds.add(positive.id);
    pairs.push({
      key: `refund-${positive.id}-${negative.id}`,
      positive,
      negative,
    });
  }

  const pairedIds = new Set<number>();
  for (const pair of pairs) {
    pairedIds.add(pair.positive.id);
    pairedIds.add(pair.negative.id);
  }
  return { pairs, pairedIds };
}
