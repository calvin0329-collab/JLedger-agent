// 分类下钻: one category's month — total, budget usage, change vs
// last month's same period, the subcategory composition (amount /
// share, summed from line items exactly as before; 税费 last in
// neutral grey), then ONE timeline of transactions, newest first.
// One receipt = one row: in the default 全部 mode each transaction
// appears once at its whole amount; tapping a subcategory filters
// the timeline to that subcategory's slice (row amount = the
// subcategory subtotal, grey 共 $整单 underneath, rows summing to
// the subcategory total). Tapping a row opens the full receipt
// (TxDetailSheet), highlighting the filtered subcategory. Pending
// transactions are named in the footer and excluded from every
// number. (design-review spec, the owner-approved 2026-12-20.)

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { api } from "./api";
import {
  TAX_SUBCATEGORY,
  budgetBarColor,
  fmtMoney,
  isAheadOfPace,
  isCurrentMonth,
  isFixedBill,
  monthShort,
  monthTimeProgress,
} from "./lib";
import { useTaxonomy } from "./taxonomy";
import { TxDetailSheet } from "./Spotlight";
import { Money, type Tx } from "./ui";

type Row = {
  key: string;
  tx: Tx;
  /** Main amount: whole transaction in 全部 mode, subcategory
   * subtotal when filtered. */
  amountCents: number;
  meta: string;
};

function byTimeDesc(a: Tx, b: Tx): number {
  if (a.date !== b.date) return a.date < b.date ? 1 : -1;
  const at = a.time ?? "";
  const bt = b.time ?? "";
  if (at !== bt) return at < bt ? 1 : -1;
  return b.id - a.id;
}

export function CategoryDrill({
  month,
  category,
  onBack,
}: {
  month: string;
  category: string;
  onBack: () => void;
}) {
  const [selectedSub, setSelectedSub] = useState<string | null>(null);
  const [detailTx, setDetailTx] = useState<Tx | null>(null);
  const { labelFor, metaFor, categories } = useTaxonomy();
  const detail = useQuery({
    queryKey: ["categoryDetail", month, category],
    queryFn: () => api.getCategoryDetail({ month, category }),
  });
  const data = detail.data;
  const meta = metaFor(category);
  const isIncome =
    categories.find((c) => c.name === category)?.type === "income" ||
    category === "Salary" ||
    category === "Other Income";

  const budget = data?.budgetCents ?? null;
  const usedPct =
    budget !== null && budget > 0 && data
      ? Math.round((data.totalCents / budget) * 100)
      : null;
  const prevDelta =
    data && data.prevSamePeriodCents > 0
      ? ((data.totalCents - data.prevSamePeriodCents) /
          data.prevSamePeriodCents) *
        100
      : null;
  // Comparison capsule follows §6.1: "better" is neutral, never
  // emerald (income-only); "worse" is danger-tinted.
  const deltaGood =
    prevDelta !== null &&
    (isIncome ? prevDelta >= 0 : prevDelta <= 0);
  const paceGap =
    budget !== null && data
      ? isAheadOfPace({
          category,
          spentCents: data.totalCents,
          limitCents: budget,
          month,
        })
      : null;

  // Composition: amount order as returned, 税费 pinned last.
  const subcategories = [...(data?.subcategories ?? [])].sort((a, b) => {
    const aTax = a.subcategory === TAX_SUBCATEGORY ? 1 : 0;
    const bTax = b.subcategory === TAX_SUBCATEGORY ? 1 : 0;
    return aTax - bTax;
  });
  const selectedBucket = selectedSub
    ? subcategories.find((s) => s.subcategory === selectedSub)
    : undefined;

  // Timeline rows. 全部: dedupe the per-subcategory entries back to
  // one row per transaction at its whole amount (rows sum to the
  // category total). Filtered: that bucket's entries at their
  // subtotal (rows sum to the subcategory total). No ghost amounts.
  const rows: Row[] = (() => {
    if (!data) return [];
    if (selectedBucket) {
      return [...selectedBucket.entries]
        .sort((a, b) => byTimeDesc(a.tx, b.tx))
        .map((entry) => {
          const inSub = entry.tx.lineItems.filter(
            (i) => (i.subcategory || "未细分") === selectedBucket.subcategory,
          ).length;
          const metaParts = [entry.date.slice(5)];
          if (entry.itemCount > 0)
            metaParts.push(`${inSub}/${entry.itemCount} 项`);
          return {
            key: entry.key,
            tx: entry.tx,
            amountCents: entry.amountCents,
            meta: metaParts.join(" · "),
          };
        });
    }
    const byTx = new Map<number, { tx: Tx; shares: Map<string, number> }>();
    for (const sub of data.subcategories) {
      for (const entry of sub.entries) {
        const cur = byTx.get(entry.tx.id) ?? {
          tx: entry.tx,
          shares: new Map<string, number>(),
        };
        cur.shares.set(sub.subcategory, entry.amountCents);
        byTx.set(entry.tx.id, cur);
      }
    }
    return [...byTx.values()]
      .sort((a, b) => byTimeDesc(a.tx, b.tx))
      .map(({ tx, shares }) => {
        // Top-2 consumption subcategories by share; 税费 never listed.
        const consumption = [...shares.entries()]
          .filter(([sub]) => sub !== TAX_SUBCATEGORY && sub !== "未细分")
          .sort((a, b) => b[1] - a[1])
          .map(([sub]) => sub);
        const subLabel =
          consumption.length > 2
            ? `${consumption.slice(0, 2).join("、")}等`
            : consumption.join("、");
        const metaParts = [tx.date.slice(5)];
        if (tx.lineItems.length > 0)
          metaParts.push(`${tx.lineItems.length} 项`);
        if (subLabel) metaParts.push(subLabel);
        return {
          key: `${tx.id}`,
          tx,
          amountCents: tx.amountCents,
          meta: metaParts.join(" · "),
        };
      });
  })();
  const rowsTotal = rows.reduce((s, r) => s + r.amountCents, 0);

  return (
    <div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label="返回总览"
          onClick={onBack}
          className="glass press-scale flex h-11 w-11 items-center justify-center rounded-full text-[var(--label)]"
        >
          <ChevronLeft size={22} aria-hidden />
        </button>
        <p className="text-body text-[var(--label-2)]">
          总览 · {monthShort(month)}
        </p>
      </div>

      <h1 className="mt-4 text-title-l font-bold leading-tight text-[var(--label)]">
        {labelFor(category)}
      </h1>

      <section aria-label={`${labelFor(category)} 本月汇总`} className="card mt-4 p-4">
        {detail.isPending ? (
          <div className="space-y-3">
            <div className="skeleton h-10 w-44" />
            <div className="skeleton h-5 w-64" />
          </div>
        ) : detail.error ? (
          <p role="alert" className="text-callout" style={{ color: "var(--danger-text)" }}>
            分类明细加载失败，返回后重试。
          </p>
        ) : data ? (
          <>
            <p>
              <Money
                cents={data.totalCents}
                tier="hero"
                tone={isIncome ? "income" : "expense"}
              />
            </p>
            <p className="mt-1.5 text-callout text-[var(--label-2)]">
              {budget !== null && (
                <>
                  预算 <Money cents={budget} />
                  {usedPct !== null && <> · 已用 {usedPct}%</>}
                  {" · "}
                </>
              )}
              {prevDelta !== null ? (
                <>
                  比上月同期{" "}
                  <span
                    className="tnum font-semibold"
                    style={{ color: deltaGood ? "var(--label)" : "var(--danger-text)" }}
                  >
                    {prevDelta > 0 ? "+" : ""}
                    {prevDelta.toFixed(1)}%
                  </span>
                </>
              ) : (
                "上月同期暂无数据可比"
              )}
            </p>
            {budget !== null && budget > 0 && (
              <>
                <div
                  className="relative mt-3 h-1.5 overflow-hidden rounded-full"
                  style={{ background: "var(--surface-2)" }}
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(0, Math.min(100, (data.totalCents / budget) * 100))}%`,
                      background: budgetBarColor(data.totalCents, budget, meta.color),
                    }}
                  />
                  {isCurrentMonth(month) && !isFixedBill(category) && (
                    <span
                      aria-hidden
                      className="absolute top-0 h-full w-[2px] bg-[var(--progress-tick)]"
                      style={{
                        left: `calc(${monthTimeProgress(month) * 100}% - 1px)`,
                        boxShadow: "var(--progress-tick-shadow)",
                      }}
                    />
                  )}
                </div>
                {data.totalCents > budget ? (
                  <p className="mt-1.5 text-footnote font-semibold" style={{ color: "var(--danger-text)" }}>
                    超 <Money cents={data.totalCents - budget} tone="negative" />
                  </p>
                ) : isFixedBill(category) ? (
                  <p className="mt-1.5 text-footnote text-[var(--label-2)]">
                    {data.totalCents >= budget * 0.99 ? "已付清" : "未付"}
                  </p>
                ) : paceGap !== null ? (
                  <p className="mt-1.5 text-footnote font-semibold" style={{ color: "var(--status-pending-text)" }}>
                    比时间快 {Math.round(paceGap * 100)}%
                  </p>
                ) : isCurrentMonth(month) ? (
                  <p className="tnum mt-1.5 text-footnote text-[var(--label-2)]">
                    时间进度 {Math.round(monthTimeProgress(month) * 100)}%
                  </p>
                ) : null}
              </>
            )}
          </>
        ) : null}
      </section>

      <div className="mt-6 flex items-baseline justify-between px-1">
        <h2 className="text-title-2 font-bold text-[var(--label)]">小类构成</h2>
        <p className="text-footnote text-[var(--label-2)]">点小类筛选，再点取消</p>
      </div>
      <section aria-label="小类构成" className="card mt-3 overflow-hidden">
        {detail.isPending && (
          <div className="space-y-3 p-4">
            <div className="skeleton h-12 w-full" />
            <div className="skeleton h-12 w-full" />
          </div>
        )}
        {data && subcategories.length === 0 && (
          <p className="px-4 py-6 text-callout text-[var(--label-2)]">
            本月这个分类还没有已入账的记录。
          </p>
        )}
        <ul className="ios-list ios-list-plain">
          {subcategories.map((sub) => {
            const pct =
              data && data.totalCents > 0
                ? (sub.totalCents / data.totalCents) * 100
                : 0;
            const isTax = sub.subcategory === TAX_SUBCATEGORY;
            const isSelected = selectedSub === sub.subcategory;
            return (
              <li key={sub.subcategory}>
                <button
                  type="button"
                  aria-pressed={isSelected}
                  aria-label={`${isSelected ? "取消筛选" : "筛选"}小类 ${sub.subcategory}，${fmtMoney(sub.totalCents)}`}
                  onClick={() =>
                    setSelectedSub(isSelected ? null : sub.subcategory)
                  }
                  className="press-row min-h-11 w-full px-4 py-3 text-left"
                  style={
                    isSelected
                      ? { background: "var(--accent-soft)" }
                      : undefined
                  }
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span
                      className={`flex items-center gap-1.5 text-body ${isSelected ? "font-semibold" : "font-medium"}`}
                      style={{
                        color: isTax && !isSelected
                          ? "var(--label-2)"
                          : "var(--label)",
                      }}
                    >
                      {sub.subcategory}
                      {isSelected && (
                        <Check
                          size={16}
                          aria-hidden
                          className="text-[var(--accent)]"
                        />
                      )}
                    </span>
                    <span className="flex items-baseline gap-2">
                      <span className="tnum text-callout" style={{ color: "var(--label-3)" }}>
                        {pct.toFixed(1)}%
                      </span>
                      <span className="tnum text-callout font-semibold text-[var(--label)]">
                        <Money cents={sub.totalCents} />
                      </span>
                    </span>
                  </span>
                  <span className="mt-2 block h-1.5 overflow-hidden rounded-full" style={{ background: "var(--separator)" }}>
                    <span
                      className="block h-full rounded-full"
                      style={{
                        width: `${sub.totalCents <= 0 ? 0 : Math.max(2, Math.min(100, pct))}%`,
                        background: isTax ? "var(--cat-other)" : meta.color,
                      }}
                    />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <div className="mt-6 flex items-baseline justify-between px-1">
        <h2 className="text-title-2 font-bold text-[var(--label)]">
          {selectedBucket ? `${selectedBucket.subcategory} · 交易` : "全部交易"}
        </h2>
        {data && rows.length > 0 && (
          <p className="tnum text-footnote text-[var(--label-2)]">
            {rows.length} 笔 · 合计 <Money cents={rowsTotal} />
          </p>
        )}
      </div>
      <section
        aria-label={selectedBucket ? `${selectedBucket.subcategory} 交易列表` : "全部交易列表"}
        className="card mt-3 overflow-hidden"
      >
        {detail.isPending && (
          <div className="space-y-3 p-4">
            <div className="skeleton h-12 w-full" />
            <div className="skeleton h-12 w-full" />
          </div>
        )}
        {data && rows.length === 0 && (
          <p className="px-4 py-6 text-callout text-[var(--label-2)]">
            本月这个分类还没有已入账的记录。
          </p>
        )}
        <ul className="ios-list ios-list-plain">
          {rows.map((row) => {
            const isShare = row.amountCents !== row.tx.amountCents;
            const name = row.tx.merchant || labelFor(category);
            return (
              <li key={row.key}>
                <button
                  type="button"
                  aria-label={`打开小票 ${name}，${row.tx.date}，${
                    isShare
                      ? `本小类 ${fmtMoney(row.amountCents)}，共 ${fmtMoney(row.tx.amountCents)}`
                      : fmtMoney(row.amountCents)
                  }`}
                  onClick={() => setDetailTx(row.tx)}
                  className="press-row flex min-h-11 w-full items-center gap-2 px-4 py-3 text-left"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-medium text-[var(--label)]">
                      {name}
                    </span>
                    <span className="mt-0.5 block truncate text-footnote text-[var(--label-2)]">
                      {row.meta}
                    </span>
                    {row.tx.note && row.tx.note !== name && (
                      <span className="mt-0.5 block truncate text-footnote text-[var(--label-2)]">
                        {row.tx.note}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block">
                      <Money cents={row.amountCents} tier="row" tone={isIncome ? "income" : "expense"} />
                    </span>
                    {isShare && (
                      <span className="tnum mt-0.5 block text-caption text-[var(--label-2)]">
                        共 <Money cents={row.tx.amountCents} />
                      </span>
                    )}
                  </span>
                  <ChevronRight
                    size={16}
                    aria-hidden
                    className="shrink-0 text-[var(--label-3)]"
                  />
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {data && data.pending.length > 0 && (
        <p className="tnum mt-4 px-1 text-footnote leading-snug text-[var(--label-2)]">
          不含待核实 {data.pending.length} 笔，净额{" "}
          <Money cents={data.pending.reduce((s, p) => s + p.amountCents, 0)} />（
          {data.pending
            .map((p) => `${p.merchant || labelFor(category)} ${fmtMoney(p.amountCents)}`)
            .join("、")}
          ），放行后才计入。
        </p>
      )}

      {detailTx && (
        <TxDetailSheet
          tx={detailTx}
          highlightSubcategory={selectedSub ?? undefined}
          onClose={() => setDetailTx(null)}
        />
      )}
    </div>
  );
}
