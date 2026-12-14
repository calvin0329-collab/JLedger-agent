// 分类下钻 (spec 03): one category's month — total, budget usage, change
// vs last month's same period, then subcategories by amount, each
// expandable to its individual entries. Pending transactions in the
// category are named in the footer and excluded from every number.

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { api } from "./api";
import {
  budgetBarColor,
  fmtMoney,
  isCurrentMonth,
  monthShort,
  monthTimeProgress,
} from "./lib";
import { useTaxonomy } from "./taxonomy";
import { KpiMoney } from "./ui";

export function CategoryDrill({
  month,
  category,
  onBack,
}: {
  month: string;
  category: string;
  onBack: () => void;
}) {
  const [expanded, setExpanded] = useState<string | null>(null);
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
  // For spending, less than last month is good (green); for income, more is.
  const deltaGood =
    prevDelta !== null &&
    (isIncome ? prevDelta >= 0 : prevDelta <= 0);

  return (
    <div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label="返回总览"
          onClick={onBack}
          className="glass press-scale flex h-11 w-11 items-center justify-center rounded-full text-[var(--text)]"
        >
          <ChevronLeft size={22} aria-hidden />
        </button>
        <p className="text-[17px] text-[var(--dim)]">
          总览 · {monthShort(month)}
        </p>
      </div>

      <h1 className="mt-4 text-[34px] font-bold leading-tight text-[var(--text)]">
        {labelFor(category)}
      </h1>

      <section aria-label={`${labelFor(category)} 本月汇总`} className="card mt-4 p-4">
        {detail.isPending ? (
          <div className="space-y-3">
            <div className="skeleton h-10 w-44" />
            <div className="skeleton h-5 w-64" />
          </div>
        ) : detail.error ? (
          <p role="alert" className="text-sm" style={{ color: "var(--danger-text)" }}>
            分类明细加载失败，返回后重试。
          </p>
        ) : data ? (
          <>
            <p
              className="text-4xl font-bold tracking-tight"
              style={{ color: isIncome ? "var(--income)" : "var(--text)" }}
            >
              <KpiMoney
                cents={data.totalCents}
                prefix={isIncome && data.totalCents > 0 ? "+" : ""}
              />
            </p>
            <p className="mt-1.5 text-[15px] text-[var(--dim)]">
              {budget !== null && (
                <>
                  预算 {fmtMoney(budget)}
                  {usedPct !== null && <> · 已用 {usedPct}%</>}
                  {" · "}
                </>
              )}
              {prevDelta !== null ? (
                <>
                  比上月同期{" "}
                  <span
                    className="tnum font-semibold"
                    style={{ color: deltaGood ? "var(--positive)" : "var(--danger-text)" }}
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
                  className="relative mt-3 h-2.5 overflow-hidden rounded-full"
                  style={{ background: "var(--surface-alt)" }}
                >
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${Math.max(0, Math.min(100, (data.totalCents / budget) * 100))}%`,
                      background: budgetBarColor(data.totalCents, budget, category),
                    }}
                  />
                  {isCurrentMonth(month) && (
                    <span
                      aria-hidden
                      className="absolute top-0 h-full w-[2px] bg-white"
                      style={{
                        left: `calc(${monthTimeProgress(month) * 100}% - 1px)`,
                        boxShadow: "0 0 2px rgba(0,0,0,0.45)",
                      }}
                    />
                  )}
                </div>
                {isCurrentMonth(month) && (
                  <p className="tnum mt-1.5 text-[13px] text-[var(--dim)]">
                    时间进度 {Math.round(monthTimeProgress(month) * 100)}%
                  </p>
                )}
              </>
            )}
          </>
        ) : null}
      </section>

      <h2 className="mt-6 px-1 text-xl font-bold text-[var(--text)]">小类</h2>
      <section aria-label="小类列表" className="card mt-3 overflow-hidden">
        {detail.isPending && (
          <div className="space-y-3 p-4">
            <div className="skeleton h-12 w-full" />
            <div className="skeleton h-12 w-full" />
          </div>
        )}
        {data && data.subcategories.length === 0 && (
          <p className="px-4 py-6 text-sm text-[var(--dim)]">
            本月这个分类还没有已入账的记录。
          </p>
        )}
        <ul className="ios-list ios-list-plain">
          {(data?.subcategories ?? []).map((sub) => {
            const pct =
              data && data.totalCents > 0
                ? (sub.totalCents / data.totalCents) * 100
                : 0;
            const isOpen = expanded === sub.subcategory;
            return (
              <li key={sub.subcategory}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-label={`${isOpen ? "收起" : "展开"}小类 ${sub.subcategory}`}
                  onClick={() => setExpanded(isOpen ? null : sub.subcategory)}
                  className="press-row w-full px-4 py-3 text-left"
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="text-[17px] font-medium text-[var(--text)]">
                      {sub.subcategory}
                    </span>
                    <span className="flex items-baseline gap-2">
                      <span className="tnum text-sm" style={{ color: "var(--tertiary)" }}>
                        {pct.toFixed(1)}%
                      </span>
                      <span className="tnum text-[17px] font-semibold text-[var(--text)]">
                        {fmtMoney(sub.totalCents)}
                      </span>
                      {isOpen ? (
                        <ChevronDown
                          size={16}
                          aria-hidden
                          className="shrink-0 text-[var(--tertiary)]"
                        />
                      ) : (
                        <ChevronRight
                          size={16}
                          aria-hidden
                          className="shrink-0 text-[var(--tertiary)]"
                        />
                      )}
                    </span>
                  </span>
                  <span className="mt-2 block h-1.5 overflow-hidden rounded-full" style={{ background: "var(--border)" }}>
                    <span
                      className="block h-full rounded-full"
                      style={{
                        width: `${sub.totalCents <= 0 ? 0 : Math.max(2, Math.min(100, pct))}%`,
                        background: meta.color,
                      }}
                    />
                  </span>
                </button>
                {isOpen && (
                  <div className="px-4 pb-3">
                    <ul className="ios-list ios-list-plain rounded-2xl px-3" style={{ background: "var(--surface-alt)" }}>
                      {sub.entries.map((entry) => (
                        <li key={entry.key} className="py-2">
                          <div className="flex items-baseline justify-between gap-3">
                            <p className="min-w-0 flex-1 truncate text-[15px] text-[var(--text)]">
                              {entry.name}
                            </p>
                            <p className="tnum shrink-0 text-[15px] text-[var(--text)]">
                              {fmtMoney(entry.amountCents)}
                            </p>
                          </div>
                          <p className="mt-0.5 truncate text-[13px] text-[var(--dim)]">
                            {entry.date.slice(5)}
                            {entry.merchant && entry.merchant !== entry.name
                              ? ` · ${entry.merchant}`
                              : ""}
                          </p>
                          {entry.note && entry.note !== entry.name && (
                            <p className="mt-0.5 truncate text-[13px] text-[var(--dim)]">
                              {entry.note}
                            </p>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {data && data.pending.length > 0 && (
        <p className="tnum mt-4 px-1 text-[13px] leading-snug text-[var(--dim)]">
          不含待核实 {data.pending.length} 笔，净额{" "}
          {fmtMoney(data.pending.reduce((s, p) => s + p.amountCents, 0))}（
          {data.pending
            .map((p) => `${p.merchant || labelFor(category)} ${fmtMoney(p.amountCents)}`)
            .join("、")}
          ），放行后才计入。
        </p>
      )}
    </div>
  );
}
