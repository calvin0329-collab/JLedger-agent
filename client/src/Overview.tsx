// 总览 (design-spec §6.1): month capsule + big title, the
// "需要注意" card, the expense main card (cumulative line or daily
// heatmap, composition bar + legend), the 收入/结余 summary row
// (income opens its detail page), and the full category list.
// No segmented metric switch; net worth lives only on its tab.
// Only confirmed transactions count — getMonthOverview excludes
// pending and transfers.

import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Gauge,
  Plus,
  TriangleAlert,
} from "lucide-react";
import { api, type ApiResponse } from "./api";
import {
  budgetBarColor,
  dailyAllowance,
  isAheadOfPace,
  isCurrentMonth,
  daysElapsed,
  daysInMonth,
  fmtMoney,
  monthShort,
  monthTimeProgress,
  overspendAlerts,
  pendingAlert,
  shiftMonth,
} from "./lib";
import { useTaxonomy } from "./taxonomy";
import { CategoryIcon, Money, MonthCapsule, Segmented } from "./ui";

type OverviewData = ApiResponse<typeof api, "getMonthOverview">;

/** Cumulative cents per day-of-month (1-based index into the array). */
function cumulativeByDay(
  daily: { date: string; totalCents: number }[],
  totalDays: number,
  uptoDay: number,
): number[] {
  const per = new Array<number>(totalDays + 1).fill(0);
  for (const d of daily) {
    const day = Number.parseInt(d.date.slice(8), 10);
    if (day >= 1 && day <= totalDays) per[day] = (per[day] ?? 0) + d.totalCents;
  }
  const out: number[] = [];
  let sum = 0;
  for (let day = 1; day <= uptoDay; day++) {
    sum += per[day] ?? 0;
    out.push(sum);
  }
  return out;
}

function CumulativeChart({
  month,
  current,
  previous,
  color,
  budgetCents,
}: {
  month: string;
  current: number[];
  previous: number[];
  color: string;
  budgetCents?: number | null;
}) {
  const totalDays = daysInMonth(month);
  const prevTotalDays = daysInMonth(shiftMonth(month, -1));
  const W = 340;
  const H = 150;
  const pad = 8;
  const max = Math.max(1, ...current, ...previous, budgetCents ?? 0);
  const min = Math.min(0, ...current, ...previous);
  const range = Math.max(1, max - min);
  const px = (dayIdx: number, days: number) =>
    pad + (days <= 1 ? 0 : (dayIdx / (days - 1)) * (W - pad * 2));
  const topPad = 24;
  const py = (v: number) =>
    H - pad - ((v - min) / range) * (H - pad - topPad);
  const line = (arr: number[], days: number) =>
    arr
      .map(
        (v, i) =>
          `${i === 0 ? "M" : "L"}${px(i, days).toFixed(1)},${py(v).toFixed(1)}`,
      )
      .join(" ");
  const lastCur = current[current.length - 1];
  const todayIndex = Math.max(0, current.length - 1);
  const isCurrent = isCurrentMonth(month);
  const ticks = [1, 10, 20, totalDays].filter(
    (d, i, arr) => d <= totalDays && arr.indexOf(d) === i,
  );
  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full"
        role="img"
        aria-label="本月累计与上月累计对比折线图"
      >
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line
            key={f}
            x1={pad}
            x2={W - pad}
            y1={py(min + range * f)}
            y2={py(min + range * f)}
            stroke="var(--separator)"
            strokeWidth={0.5}
          />
        ))}
        <text
          x={W - pad}
          y={Math.max(10, py(max) - 3)}
          textAnchor="end"
          fontSize="12"
          fontWeight="500"
          fill="var(--label-3)"
        >
          <Money cents={max} />
        </text>
        {budgetCents ? (
          <line
            x1={pad}
            x2={W - pad}
            y1={py(budgetCents)}
            y2={py(budgetCents)}
            stroke="var(--label-3)"
            strokeWidth={1.2}
            strokeDasharray="5 4"
          />
        ) : null}
        {previous.length > 1 && (
          <path
            d={line(previous, prevTotalDays)}
            fill="none"
            stroke="var(--last-month)"
            strokeWidth={2}
            strokeDasharray="5 5"
            strokeLinejoin="round"
          />
        )}
        {current.length > 1 && (
          <path
            d={line(current, totalDays)}
            fill="none"
            stroke={color}
            strokeWidth={2.25}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {current.length >= 1 && lastCur !== undefined && (
          <>
            <circle
              cx={px(todayIndex, totalDays)}
              cy={py(lastCur)}
              r={8}
              fill={color}
              opacity={0.18}
            />
            <circle
              cx={px(todayIndex, totalDays)}
              cy={py(lastCur)}
              r={3.5}
              fill={color}
              stroke="var(--surface)"
              strokeWidth={2.5}
            />
          </>
        )}
        {isCurrent && lastCur !== undefined ? (
          <text
            x={Math.min(
              W - pad - 12,
              Math.max(pad + 12, px(todayIndex, totalDays)),
            )}
            y={Math.max(12, py(lastCur) - 12)}
            textAnchor="middle"
            fontSize="12"
            fontWeight="500"
            fill="var(--label-3)"
          >
            今天
          </text>
        ) : null}
      </svg>
      <div
        className="relative mt-1 h-4 text-caption font-medium"
        style={{ color: "var(--label-3)" }}
      >
        {ticks.map((d) => (
          <span
            key={d}
            className="tnum absolute -translate-x-1/2"
            style={{ left: `${(px(d - 1, totalDays) / W) * 100}%` }}
          >
            {d}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Daily view (design-spec §6.1.1): a Monday-first calendar heatmap.
 * Cells are 1:1 squares, gap 4, --r-cell corners, filled on the
 * --accent five-step scale (18/38/58/78/100%) by square-root share
 * of the month's biggest day; zero days are --surface-2, future days
 * show only a 35%-opacity date number and cannot be tapped, today
 * carries a 2px --accent inset ring. A net-refund day stays
 * --surface-2 with an outline so the legend can name it. */
const HEAT_STEPS = [18, 38, 58, 78, 100] as const;

function heatStep(cents: number, max: number): number {
  if (cents <= 0 || max <= 0) return 0;
  const t = Math.sqrt(cents / max);
  return HEAT_STEPS[Math.min(4, Math.max(0, Math.ceil(t * 5) - 1))] ?? 18;
}

function DailyHeatmap({
  month,
  daily,
  onOpenFlowDay,
}: {
  month: string;
  daily: OverviewData["dailyExpenses"];
  onOpenFlowDay: (date: string) => void;
}) {
  const totalDays = daysInMonth(month);
  const perDay = new Array<number>(totalDays + 1).fill(0);
  for (const d of daily) {
    const day = Number.parseInt(d.date.slice(8), 10);
    if (day >= 1 && day <= totalDays)
      perDay[day] = (perDay[day] ?? 0) + d.totalCents;
  }
  const days = Array.from({ length: totalDays }, (_, i) => ({
    day: i + 1,
    cents: perDay[i + 1] ?? 0,
  }));
  const maxDay = days.reduce(
    (best, d) => (d.cents > best.cents ? d : best),
    { day: 0, cents: 0 },
  );
  const max = Math.max(1, maxDay.cents);
  const hasRefund = days.some((d) => d.cents < 0);
  const [year = 1970, monthNum = 1] = month.split("-").map(Number);
  const leadBlanks = (new Date(year, monthNum - 1, 1).getDay() + 6) % 7;
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const dateOf = (day: number) =>
    `${month}-${String(day).padStart(2, "0")}`;
  const weekdays = ["一", "二", "三", "四", "五", "六", "日"];
  return (
    <div>
      <div
        className="grid grid-cols-7 gap-1"
        role="group"
        aria-label={`每日支出热力图：${days
          .filter((d) => d.cents !== 0)
          .map((d) => `${d.day}日 ${fmtMoney(d.cents)}`)
          .join("，")}`}
      >
        {weekdays.map((w) => (
          <span
            key={w}
            aria-hidden
            className="pb-0.5 text-center text-caption font-medium text-[var(--label-3)]"
          >
            {w}
          </span>
        ))}
        {Array.from({ length: leadBlanks }, (_, i) => (
          <span key={`blank-${i}`} aria-hidden />
        ))}
        {days.map((d) => {
          const date = dateOf(d.day);
          const isToday = date === todayStr;
          const isFuture = date > todayStr;
          const step = heatStep(d.cents, max);
          const background = isFuture
            ? "transparent"
            : step > 0
              ? `color-mix(in srgb, var(--accent) ${step}%, var(--surface))`
              : "var(--surface-2)";
          const color = isFuture
            ? "var(--label-3)"
            : step >= 58
              ? "var(--on-accent)"
              : "var(--label)";
          return (
            <button
              key={d.day}
              type="button"
              disabled={isFuture}
              aria-label={`查看${monthShort(month)}${d.day}日流水${isToday ? "，今天" : ""}，${
                d.cents < 0
                  ? `净退款 ${fmtMoney(-d.cents)}`
                  : `支出 ${fmtMoney(d.cents)}`
              }`}
              onClick={() => onOpenFlowDay(date)}
              className="press-scale tnum flex aspect-square w-full items-center justify-center text-caption"
              style={{
                background,
                color,
                opacity: isFuture ? 0.35 : 1,
                borderRadius: "var(--r-cell)",
                fontWeight: isToday ? 700 : 500,
                boxShadow: isToday
                  ? "inset 0 0 0 2px var(--accent)"
                  : d.cents < 0 && !isFuture
                    ? "inset 0 0 0 1px var(--label-3)"
                    : undefined,
              }}
            >
              {d.day}
            </button>
          );
        })}
      </div>
      <div className="mt-3 flex items-center justify-between gap-3 text-micro font-semibold text-[var(--label-3)]">
        <span className="flex items-center gap-1.5">
          少
          <span aria-hidden className="flex gap-[3px]">
            {HEAT_STEPS.map((step) => (
              <span
                key={step}
                className="h-3 w-3"
                style={{
                  borderRadius: 4,
                  background: `color-mix(in srgb, var(--accent) ${step}%, var(--surface))`,
                }}
              />
            ))}
          </span>
          多
          {hasRefund && (
            <span className="ml-1.5 flex items-center gap-1">
              <span
                aria-hidden
                className="h-3 w-3"
                style={{
                  borderRadius: 4,
                  background: "var(--surface-2)",
                  boxShadow: "inset 0 0 0 1px var(--label-3)",
                }}
              />
              净退款
            </span>
          )}
        </span>
        <span className="tnum shrink-0">
          {maxDay.cents > 0
            ? `单日最高 ${maxDay.day}日 ${fmtMoney(maxDay.cents)}`
            : "本月暂无支出"}
        </span>
      </div>
    </div>
  );
}

// ---------- income detail (design-spec §6.1 summary row) ----------
// Tapping 收入 in the summary row opens this page: the emerald
// coverage card and the 6-month bars live here, not on the home
// screen. Emerald is income-only (§1.8); amounts are <Money>.


type IncomeTx = ApiResponse<typeof api, "listTransactions">["items"][number];

function SegmentEyebrow({ children }: { children: string }) {
  return (
    <p className="text-callout font-medium" style={{ color: "var(--on-accent)" }}>
      {children}
    </p>
  );
}

function IncomeDetail({
  month,
  data,
  items,
  itemsPending,
  onAdd,
  onOpenFlowDay,
}: {
  month: string;
  data: OverviewData;
  items: IncomeTx[];
  itemsPending: boolean;
  onAdd: () => void;
  onOpenFlowDay: (date: string) => void;
}) {
  const { labelFor } = useTaxonomy();
  const income = data.totalIncomeCents;
  const expense = data.totalExpenseCents;
  const balance = income - expense;
  const count = data.incomeCount;
  const coverage =
    expense > 0 ? Math.round((income / expense) * 100) : null;
  const insight =
    count === 0
      ? "本月还没有入账，记下第一笔后这里会算覆盖率。"
      : coverage === null
        ? `本月 ${count} 笔入账，本月暂无支出。`
        : `本月 ${count} 笔入账，已覆盖当前支出的 ${coverage}%。`;
  const barMax = Math.max(income, expense, 1);
  const history = data.incomeHistory;
  const historyMax = Math.max(0, ...history.map((h) => h.totalCents));
  const sources = data.incomeByCategory.filter((c) => c.totalCents > 0);

  return (
    <>
      {/* coverage card */}
      <section
        aria-label="本月总收入"
        className="card mt-4 px-4 pb-5 pt-4"
        style={{ background: "var(--income-surface)" }}
      >
        <div className="flex items-center justify-between gap-3">
          <SegmentEyebrow>本月总收入</SegmentEyebrow>
          <span
            className="tnum shrink-0 rounded-full px-2.5 py-1 text-footnote font-semibold"
            style={{
              background:
                "color-mix(in srgb, var(--on-accent) 18%, transparent)",
              color: "var(--on-accent)",
            }}
          >
            结余 <Money cents={balance} tone="on-brand" sign="always" />
          </span>
        </div>
        <p className="mt-1">
          <Money cents={income} tier="hero" tone="on-brand" />
        </p>
        <p
          className="mt-3 rounded-[var(--r-inset)] px-4 py-3 text-body font-semibold"
          style={{
            background: "color-mix(in srgb, var(--on-accent) 14%, transparent)",
            color: "var(--on-accent)",
          }}
        >
          {insight}
        </p>
        <div className="mt-4 space-y-3">
          {[
            { label: "收入", cents: income, color: "var(--on-accent)" },
            { label: "支出", cents: expense, color: "color-mix(in srgb, var(--on-accent) 45%, transparent)" },
          ].map((row) => (
            <div key={row.label}>
              <p className="tnum text-callout" style={{ color: "var(--on-accent)" }}>
                {row.label} <Money cents={row.cents} tone="on-brand" />
              </p>
              <div
                className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full"
                style={{ background: "color-mix(in srgb, var(--on-accent) 22%, transparent)" }}
                role="img"
                aria-label={`${row.label} ${fmtMoney(row.cents)}`}
              >
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.max(0, Math.min(100, (row.cents / barMax) * 100))}%`,
                    background: row.color,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* last 6 months */}
      <section aria-label="近 6 个月收入" className="card mt-4 px-4 pb-5 pt-4">
        <h2 className="text-title-2 font-bold text-[var(--label)]">
          近 6 个月收入
        </h2>
        <div
          className="mt-4 flex items-end gap-2"
          role="img"
          aria-label={`近 6 个月收入：${history
            .map((h) => `${monthShort(h.month)} ${fmtMoney(h.totalCents)}`)
            .join("，")}`}
        >
          {history.map((h) => {
            const isCurrent = h.month === month;
            const barH =
              h.totalCents > 0 && historyMax > 0
                ? Math.max(8, (h.totalCents / historyMax) * 104)
                : 3;
            return (
              <div
                key={h.month}
                className="flex min-w-0 flex-1 flex-col items-center"
              >
                <span
                  className="tnum mb-1.5 h-4 whitespace-nowrap text-caption font-semibold"
                  style={{ color: isCurrent ? "var(--label)" : "transparent" }}
                  aria-hidden={!isCurrent}
                >
                  {isCurrent ? fmtMoney(h.totalCents) : " "}
                </span>
                <span
                  aria-hidden
                  className="w-full max-w-[44px] rounded-t-[8px]"
                  style={{
                    height: barH,
                    background:
                      h.totalCents <= 0
                        ? "var(--surface-2)"
                        : isCurrent
                          ? "var(--income)"
                          : "color-mix(in srgb, var(--income) 22%, var(--surface-2))",
                  }}
                />
                <span
                  aria-hidden
                  className="mt-2 h-[0.5px] w-full"
                  style={{ background: "var(--separator)" }}
                />
                <span
                  className="mt-1.5 text-footnote"
                  style={{
                    color: isCurrent ? "var(--label)" : "var(--label-3)",
                    fontWeight: isCurrent ? 600 : 400,
                  }}
                >
                  {monthShort(h.month)}
                </span>
              </div>
            );
          })}
        </div>
        {historyMax <= 0 && (
          <p className="mt-3 text-footnote text-[var(--label-2)]">
            近 6 个月还没有入账记录。
          </p>
        )}
      </section>

      {/* entries */}
      <section aria-label="入账明细" className="card mt-4 overflow-hidden pb-2 pt-4">
        <h2 className="px-4 text-title-2 font-bold text-[var(--label)]">
          入账明细
        </h2>
        {sources.length > 0 && income > 0 && (
          <div className="mt-3 flex flex-wrap gap-2 px-4">
            {sources.map((c, i) => (
              <span
                key={c.category}
                className="tnum inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-footnote font-medium text-[var(--label)]"
                style={{ background: "var(--surface-2)" }}
              >
                <span
                  aria-hidden
                  className="h-2 w-2 rounded-full"
                  style={{
                    background:
                      i === 0
                        ? "var(--income)"
                        : "color-mix(in srgb, var(--income) 45%, var(--surface-2))",
                  }}
                />
                {labelFor(c.category)}{" "}
                {Math.round((c.totalCents / income) * 100)}%
              </span>
            ))}
          </div>
        )}
        {itemsPending ? (
          <div className="space-y-3 px-4 pb-3 pt-4">
            <div className="skeleton h-12 w-full" />
            <div className="skeleton h-12 w-full" />
          </div>
        ) : items.length === 0 ? (
          <div className="px-4 pb-4 pt-4">
            <p className="text-callout text-[var(--label-2)]">
              本月暂无入账，工资或其他收入到账后记一笔。
            </p>
            <button
              type="button"
              onClick={onAdd}
              className="press-scale mt-3 min-h-11 rounded-full px-5 py-2.5 text-callout font-semibold text-[var(--on-accent)]"
              style={{ background: "var(--income-surface)" }}
            >
              记一笔
            </button>
          </div>
        ) : (
          <ul className="mt-2">
            {items.map((tx, idx) => {
              const [, m = "", d = ""] = tx.date.split("-");
              return (
                <li key={tx.id} className="relative">
                  {idx > 0 && (
                    <span
                      aria-hidden
                      className="absolute left-4 right-0 top-0 h-[0.5px]"
                      style={{ background: "var(--divider)" }}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenFlowDay(tx.date)}
                    aria-label={`查看${Number.parseInt(m, 10)}月${Number.parseInt(d, 10)}日流水，${tx.merchant || labelFor(tx.category)} 入账 ${fmtMoney(tx.amountCents)}`}
                    className="press-row flex min-h-11 w-full items-center gap-2.5 px-4 py-2 text-left"
                  >
                    <span
                      aria-hidden
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: "var(--income)" }}
                    />
                    <span className="min-w-0 flex-1 truncate text-body font-medium text-[var(--label)]">
                      {tx.merchant || labelFor(tx.category)}
                      <span className="tnum ml-2 text-callout font-normal text-[var(--label-3)]">
                        {Number.parseInt(m, 10)}月{Number.parseInt(d, 10)}日
                      </span>
                    </span>
                    <Money cents={tx.amountCents} tier="row" tone="income" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

type CategoryRow = {
  category: string;
  totalCents: number;
  count: number;
  pendingTotalCents: number;
  pendingCount: number;
};

/** Confirmed categories plus categories that only have pending rows
 * this month (e.g. Kids & Education before the Club rows are
 * approved), so a new category is visible right away. Pending amounts
 * never count toward shares or totals — they only mark the row. */
function buildCategoryRows(data: OverviewData | undefined): CategoryRow[] {
  const rows = new Map<string, CategoryRow>();
  for (const row of data?.byCategory ?? []) {
    rows.set(row.category, {
      category: row.category,
      totalCents: row.totalCents,
      count: row.count,
      pendingTotalCents: 0,
      pendingCount: 0,
    });
  }
  for (const pendingRow of data?.pendingByCategory ?? []) {
    const cur = rows.get(pendingRow.category) ?? {
      category: pendingRow.category,
      totalCents: 0,
      count: 0,
      pendingTotalCents: 0,
      pendingCount: 0,
    };
    cur.pendingTotalCents = pendingRow.totalCents;
    cur.pendingCount = pendingRow.count;
    rows.set(pendingRow.category, cur);
  }
  return [...rows.values()].sort(
    (a, b) =>
      b.totalCents + b.pendingTotalCents - (a.totalCents + a.pendingTotalCents),
  );
}

function shareLabel(cents: number, totalConfirmed: number): string | null {
  if (totalConfirmed <= 0 || cents <= 0) return null;
  const pct = (cents / totalConfirmed) * 100;
  return pct < 1 ? "<1%" : `${Math.round(pct)}%`;
}

/** One category row (§6.1.6): 40px solid tile, name with a
 * --status-pending dot when the category has pending rows, row
 * amount, and — when a cap is set — a 6pt progress bar (§6.4 fill
 * rules; time tick only in the current month). Never folded. */
function CategoryCompositionRow({
  row,
  totalConfirmed,
  capCents,
  month,
  divider,
  onOpen,
}: {
  row: CategoryRow;
  totalConfirmed: number;
  capCents: number | null;
  month: string;
  divider: boolean;
  onOpen: (category: string) => void;
}) {
  const { labelFor, metaFor } = useTaxonomy();
  const sub = [
    shareLabel(row.totalCents, totalConfirmed),
    row.count > 0 ? `${row.count} 笔` : null,
    row.pendingCount > 0 ? `${row.pendingCount} 笔待核实` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <li className="relative">
      {divider && (
        <span
          aria-hidden
          className="absolute left-[68px] right-0 top-0 h-[0.5px]"
          style={{ background: "var(--divider)" }}
        />
      )}
      <button
        type="button"
        onClick={() => onOpen(row.category)}
        aria-label={`查看 ${labelFor(row.category)} 分类明细${row.pendingCount > 0 ? `，${row.pendingCount} 笔待核实` : ""}`}
        className="press-row flex min-h-11 w-full items-center gap-3 px-4 py-3 text-left"
      >
        <CategoryIcon category={row.category} size={40} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-body font-medium text-[var(--label)]">
            <span className="truncate">{labelFor(row.category)}</span>
            {row.pendingCount > 0 && (
              <span
                aria-hidden
                className="h-2 w-2 shrink-0 rounded-full bg-[var(--status-pending)]"
              />
            )}
          </span>
          {sub && (
            <span className="tnum mt-0.5 block text-caption text-[var(--label-3)]">
              {sub}
            </span>
          )}
          {capCents !== null && capCents > 0 && (
            <span
              aria-hidden
              className="relative mt-2 block h-1.5 overflow-hidden rounded-full"
              style={{ background: "var(--surface-2)" }}
            >
              <span
                className="block h-full rounded-full"
                style={{
                  width: `${Math.max(0, Math.min(100, (row.totalCents / capCents) * 100))}%`,
                  background: budgetBarColor(
                    row.totalCents,
                    capCents,
                    metaFor(row.category).color,
                  ),
                }}
              />
              {isCurrentMonth(month) && (
                <span
                  className="absolute top-0 h-full w-[2px] bg-[var(--progress-tick)]"
                  style={{
                    left: `calc(${monthTimeProgress(month) * 100}% - 1px)`,
                    boxShadow: "var(--progress-tick-shadow)",
                  }}
                />
              )}
            </span>
          )}
        </span>
        <Money cents={row.totalCents} tier="row" />
        <ChevronRight
          size={14}
          aria-hidden
          className="shrink-0"
          style={{ color: "var(--last-month)" }}
        />
      </button>
    </li>
  );
}

type AttentionRow = {
  key: string;
  icon: "pending" | "overspend" | "pace";
  text: ReactNode;
  actionLabel: string;
  onAction: () => void;
};

/** "需要注意" card (§6.1.3): at most three rows from the three
 * gated rules in lib.ts, in order; one calm line when none fire. */
function AttentionCard({ rows }: { rows: AttentionRow[] }) {
  if (rows.length === 0) {
    return (
      <section aria-label="需要注意" className="card mt-4 px-4 py-4">
        <p className="flex items-center gap-2 text-body text-[var(--label)]">
          <Check size={20} aria-hidden style={{ color: "var(--label-2)" }} />
          本月一切正常
        </p>
      </section>
    );
  }
  const iconFor = (kind: AttentionRow["icon"]) =>
    kind === "pending" ? (
      <CircleAlert size={28} aria-hidden style={{ color: "var(--status-pending)" }} />
    ) : kind === "overspend" ? (
      <TriangleAlert size={28} aria-hidden style={{ color: "var(--danger)" }} />
    ) : (
      <Gauge size={28} aria-hidden style={{ color: "var(--status-pending)" }} />
    );
  return (
    <section aria-label="需要注意" className="card mt-4 px-4 py-2">
      <ul>
        {rows.slice(0, 3).map((row, i) => (
          <li
            key={row.key}
            className="relative flex items-center gap-3 py-2.5"
          >
            {i > 0 && (
              <span
                aria-hidden
                className="absolute left-10 right-0 top-0 h-[0.5px]"
                style={{ background: "var(--divider)" }}
              />
            )}
            <span className="flex w-7 shrink-0 justify-center">
              {iconFor(row.icon)}
            </span>
            <span className="min-w-0 flex-1 text-body text-[var(--label)]">
              {row.text}
            </span>
            <button
              type="button"
              onClick={row.onAction}
              className="hit shrink-0 px-1 text-body font-semibold text-[var(--accent)]"
            >
              {row.actionLabel}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function OverviewTab({
  month,
  onMonthChange,
  onAdd,
  onOpenCategory,
  onOpenInbox,
  onOpenBudget,
  onOpenFlowDay,
}: {
  month: string;
  onMonthChange: (m: string) => void;
  onAdd: () => void;
  onOpenCategory: (category: string) => void;
  onOpenInbox: () => void;
  onOpenBudget: () => void;
  onOpenFlowDay: (date: string) => void;
}) {
  const [view, setView] = useState<"home" | "income">("home");
  const [mode, setMode] = useState<"cumulative" | "daily">("cumulative");
  const { labelFor, metaFor } = useTaxonomy();

  const prevMonth = shiftMonth(month, -1);
  const overview = useQuery({
    queryKey: ["overview", month],
    queryFn: () => api.getMonthOverview({ month }),
  });
  const prevOverview = useQuery({
    queryKey: ["overview", prevMonth],
    queryFn: () => api.getMonthOverview({ month: prevMonth }),
  });
  const pending = useQuery({
    queryKey: ["pending"],
    queryFn: () => api.listPending({}),
  });
  const payables = useQuery({
    queryKey: ["payables"],
    queryFn: () => api.getAccountPayables({}),
  });
  const dueAccounts = (payables.data?.accounts ?? []).filter(
    (a) => a.dueCents > 0,
  );
  const incomeTx = useQuery({
    queryKey: ["incomeTx", month],
    queryFn: () =>
      api.listTransactions({ month, type: "income", date: null, category: null, subcategory: null, query: "" }),
    enabled: view === "income",
  });

  const data = overview.data;
  const prev = prevOverview.data;
  const elapsed = daysElapsed(month);
  const totalDays = daysInMonth(month);
  const prevTotalDays = daysInMonth(prevMonth);

  const dailyFor = (d: OverviewData | undefined) => d?.dailyExpenses ?? [];

  const currentCum = useMemo(
    () => cumulativeByDay(dailyFor(data), totalDays, Math.max(0, elapsed)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, totalDays, elapsed],
  );
  const prevCum = useMemo(
    () => cumulativeByDay(dailyFor(prev), prevTotalDays, prevTotalDays),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [prev, prevTotalDays],
  );
  const prevSamePeriod = useMemo(() => {
    const cutoff = Math.min(elapsed, prevTotalDays);
    const arr = cumulativeByDay(dailyFor(prev), prevTotalDays, Math.max(0, cutoff));
    return arr[arr.length - 1] ?? 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prev, prevTotalDays, elapsed]);

  const total = data?.totalExpenseCents ?? 0;
  const income = data?.totalIncomeCents ?? 0;
  const balance = income - total;
  const diff = total - prevSamePeriod;
  const hasBaseline = Boolean(
    prev && (prev.totalIncomeCents !== 0 || prev.totalExpenseCents !== 0),
  );

  const pendingItems = pending.data?.items ?? [];
  const pendingTotal = pendingItems.reduce((s, t) => s + t.amountCents, 0);
  const categoryRows = useMemo(() => buildCategoryRows(data), [data]);
  const capMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of data?.categoryBudgets ?? []) m.set(b.category, b.limitCents);
    return m;
  }, [data]);

  // Attention rows from the three gated pure rules (§6.1.3).
  const attentionRows: AttentionRow[] = (() => {
    if (!data) return [];
    const rows: AttentionRow[] = [];
    const p = pendingAlert(pendingItems.length, pendingTotal);
    if (p) {
      rows.push({
        key: "pending",
        icon: "pending",
        text: (
          <>
            {p.count} 笔待核实 · <Money cents={p.totalCents} />
          </>
        ),
        actionLabel: "审核",
        onAction: onOpenInbox,
      });
    }
    const spentRows = categoryRows.map((r) => ({
      category: r.category,
      spentCents: r.totalCents,
      limitCents: capMap.get(r.category) ?? null,
    }));
    for (const alert of overspendAlerts(
      spentRows,
      data.monthlyBudgetCents,
      total,
    )) {
      rows.push({
        key: `over-${alert.category ?? "month"}`,
        icon: "overspend",
        text: (
          <>
            {alert.category ? labelFor(alert.category) : "本月总支出"}已超{" "}
            <Money cents={alert.overCents} tone="negative" />
          </>
        ),
        actionLabel: "看看",
        onAction: alert.category
          ? () => onOpenCategory(alert.category as string)
          : onOpenBudget,
      });
    }
    const pace = spentRows
      .map((r) => ({ ...r, gap: isAheadOfPace({ ...r, month }) }))
      .filter((r) => r.gap !== null)
      .sort((a, b) => (b.gap ?? 0) - (a.gap ?? 0))[0];
    if (pace && pace.limitCents) {
      const usedPct = Math.round((pace.spentCents / pace.limitCents) * 100);
      const timePct = Math.round(monthTimeProgress(month) * 100);
      rows.push({
        key: `pace-${pace.category}`,
        icon: "pace",
        text: `${labelFor(pace.category)}已用 ${usedPct}%，月份才过 ${timePct}%`,
        actionLabel: "看看",
        onAction: onOpenBudget,
      });
    }
    return rows;
  })();

  const confirmedRanked = useMemo(
    () =>
      categoryRows
        .filter((r) => r.totalCents > 0)
        .sort((a, b) => b.totalCents - a.totalCents),
    [categoryRows],
  );
  const totalConfirmed = confirmedRanked.reduce(
    (sum, r) => sum + r.totalCents,
    0,
  );
  // Composition: every category, own color, no aggregate segment
  // (§1.5/§6.1.4); shares under 2% still get a 3px segment.
  const composition =
    totalConfirmed > 0
      ? confirmedRanked.map((r) => ({
          category: r.category,
          label: labelFor(r.category),
          cents: r.totalCents,
          color: metaFor(r.category).color,
          share: r.totalCents / totalConfirmed,
        }))
      : null;

  const allowance =
    data?.monthlyBudgetCents != null
      ? dailyAllowance(month, data.monthlyBudgetCents, total)
      : null;

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        {view === "income" ? (
          <button
            type="button"
            aria-label="返回总览"
            onClick={() => setView("home")}
            className="glass press-scale flex h-11 w-11 items-center justify-center rounded-full text-[var(--label)]"
          >
            <ChevronLeft size={22} aria-hidden />
          </button>
        ) : (
          <MonthCapsule month={month} onChange={onMonthChange} />
        )}
        <button
          type="button"
          aria-label="记一笔"
          onClick={onAdd}
          className="glass press-scale flex h-11 w-11 items-center justify-center rounded-full text-[var(--label)]"
        >
          <Plus size={22} aria-hidden />
        </button>
      </div>

      <h1
        className="mt-5 text-title-l font-bold text-[var(--label)]"
        style={{ letterSpacing: "-0.02em" }}
      >
        {view === "income" ? "收入" : "总览"}
      </h1>

      {view === "income" ? (
        overview.isPending ? (
          <div className="card mt-4 space-y-3 px-4 py-4">
            <div className="skeleton h-5 w-24" />
            <div className="skeleton h-10 w-48" />
            <div className="skeleton h-32 w-full" />
          </div>
        ) : overview.error || !data ? (
          <p role="alert" className="card mt-4 px-4 py-5 text-callout" style={{ color: "var(--danger-text)" }}>
            本月数据加载失败，切换月份或下拉重试。
          </p>
        ) : (
          <IncomeDetail
            month={month}
            data={data}
            items={incomeTx.data?.items ?? []}
            itemsPending={incomeTx.isPending}
            onAdd={onAdd}
            onOpenFlowDay={onOpenFlowDay}
          />
        )
      ) : (
        <>
          {overview.isPending || pending.isPending ? (
            <div className="skeleton mt-4 h-14 w-full" />
          ) : data ? (
            <AttentionCard rows={attentionRows} />
          ) : null}

          {/* expense main card */}
          <section aria-label="本月支出" className="card mt-3 px-4 pb-5 pt-4">
            {overview.isPending ? (
              <div className="space-y-3">
                <div className="skeleton h-5 w-24" />
                <div className="skeleton h-10 w-48" />
                <div className="skeleton h-32 w-full" />
              </div>
            ) : overview.error ? (
              <p role="alert" className="text-callout" style={{ color: "var(--danger-text)" }}>
                本月数据加载失败，切换月份或下拉重试。
              </p>
            ) : (
              <>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-callout font-medium text-[var(--label-2)]">
                    本月支出
                  </p>
                  <Segmented
                    label="图表模式"
                    variant="micro"
                    value={mode}
                    onChange={setMode}
                    options={[
                      { value: "cumulative", label: "累计" },
                      { value: "daily", label: "每日" },
                    ]}
                  />
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-2.5">
                  <Money cents={total} tier="hero" />
                  {hasBaseline && elapsed > 0 && diff !== 0 && (
                    <span
                      className="tnum inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-footnote font-semibold"
                      style={
                        diff > 0
                          ? {
                              background:
                                "color-mix(in srgb, var(--danger) 12%, transparent)",
                              color: "var(--danger-text)",
                            }
                          : {
                              background: "var(--surface-2)",
                              color: "var(--label)",
                            }
                      }
                    >
                      {diff > 0 ? (
                        <ArrowUp size={13} strokeWidth={2.75} aria-hidden />
                      ) : (
                        <ArrowDown size={13} strokeWidth={2.75} aria-hidden />
                      )}
                      比上月同期{diff > 0 ? "多" : "少"}花{" "}
                      <Money
                        cents={Math.abs(diff)}
                        tone={diff > 0 ? "negative" : "expense"}
                      />
                    </span>
                  )}
                </div>
                {/* state sentence: daily allowance (§6.1.4) */}
                {allowance === null ? (
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-callout text-[var(--label-2)]">
                    设置月预算后，这里显示每天还能花多少
                    <button
                      type="button"
                      onClick={onOpenBudget}
                      className="hit font-semibold text-[var(--accent)]"
                    >
                      去设置
                    </button>
                  </p>
                ) : allowance.overCents > 0 ? (
                  <p
                    className="mt-2 text-body font-semibold"
                    style={{ color: "var(--danger-text)" }}
                  >
                    已超月预算{" "}
                    <Money cents={allowance.overCents} tone="negative" />
                  </p>
                ) : allowance.perDayCents !== null ? (
                  <p className="mt-2 text-body font-semibold text-[var(--label)]">
                    每天还能花 <Money cents={allowance.perDayCents} /> · 还剩{" "}
                    {allowance.daysLeft} 天
                  </p>
                ) : (
                  <p className="mt-2 text-body font-semibold text-[var(--label)]">
                    月预算内 · 还剩 <Money cents={allowance.remainingCents} />
                  </p>
                )}
                {isCurrentMonth(month) &&
                  dueAccounts.map((a) => (
                    <p
                      key={a.id}
                      className="mt-2 text-body font-semibold"
                      style={{
                        color: a.overdue
                          ? "var(--danger-text)"
                          : "var(--label)",
                      }}
                    >
                      待付账单 <Money cents={a.dueCents} /> · {a.name}
                      {a.dueDate
                        ? ` · ${Number.parseInt(a.dueDate.slice(5, 7), 10)}月${Number.parseInt(a.dueDate.slice(8), 10)}日到期`
                        : ""}
                      {a.overdue ? " · 已逾期" : ""}
                    </p>
                  ))}
                {mode !== "daily" && (
                  <div className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-micro font-semibold text-[var(--label-3)]">
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      <span aria-hidden className="inline-block h-[2.5px] w-4 rounded-full" style={{ background: "var(--accent)" }} />
                      本月
                    </span>
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      <span aria-hidden className="inline-block h-0 w-4 border-t-2 border-dashed" style={{ borderColor: "var(--last-month)" }} />
                      {monthShort(prevMonth)}
                    </span>
                    {data?.monthlyBudgetCents ? (
                      <span className="flex items-center gap-1.5 whitespace-nowrap">
                        <span aria-hidden className="inline-block h-0 w-4 border-t-2 border-dashed" style={{ borderColor: "var(--label-3)" }} />
                        月预算
                      </span>
                    ) : null}
                  </div>
                )}
                <div className="mt-2">
                  {mode === "cumulative" ? (
                    <CumulativeChart
                      month={month}
                      current={currentCum}
                      previous={prevCum}
                      color="var(--accent)"
                      budgetCents={data?.monthlyBudgetCents ?? null}
                    />
                  ) : (
                    <DailyHeatmap
                      month={month}
                      daily={data?.dailyExpenses ?? []}
                      onOpenFlowDay={onOpenFlowDay}
                    />
                  )}
                </div>
                {composition && (
                  <div className="mt-4">
                    <div
                      className="flex h-1.5 w-full gap-[2px] overflow-hidden rounded-full"
                      role="img"
                      aria-label={`分类构成：${composition
                        .map(
                          (seg) =>
                            `${seg.label} ${(seg.share * 100).toFixed(1)}%`,
                        )
                        .join("，")}`}
                    >
                      {composition.map((seg) => (
                        <span
                          key={seg.category}
                          aria-hidden
                          className="h-full shrink-0"
                          style={{
                            width: `calc(${seg.share * 100}% - 2px)`,
                            background: seg.color,
                            minWidth: seg.share < 0.02 ? 3 : undefined,
                          }}
                        />
                      ))}
                    </div>
                    {/* legend: all categories, not tappable (§5.4) —
                        the category list below is the tap target */}
                    <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1">
                      {composition.map((seg) => (
                        <span
                          key={seg.category}
                          className="tnum inline-flex items-center gap-1 text-micro font-semibold text-[var(--label-2)]"
                        >
                          <span
                            aria-hidden
                            className="h-2 w-2 rounded-full"
                            style={{ background: seg.color }}
                          />
                          {seg.label} {shareLabel(seg.cents, totalConfirmed)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>

          {/* summary row: 收入 (tappable) / 结余 (not, this round) */}
          <section aria-label="收入与结余" className="card mt-3 grid grid-cols-2 overflow-hidden">
            <button
              type="button"
              onClick={() => setView("income")}
              aria-label={`查看收入详情，本月收入 ${fmtMoney(income)}`}
              className="press-row min-h-11 px-4 py-4 text-left"
            >
              <span className="block text-footnote text-[var(--label-2)]">
                收入
              </span>
              <span className="mt-0.5 block">
                <Money
                  cents={income}
                  tier="title"
                  tone={income === 0 ? "muted" : "income"}
                />
              </span>
            </button>
            <div
              className="px-4 py-4"
              style={{ borderLeft: "0.5px solid var(--divider)" }}
            >
              <span className="block text-footnote text-[var(--label-2)]">
                结余
              </span>
              <span className="mt-0.5 block">
                <Money
                  cents={balance}
                  tier="title"
                  tone={
                    balance > 0
                      ? "income"
                      : balance < 0
                        ? "negative"
                        : "muted"
                  }
                  sign="always"
                />
              </span>
            </div>
          </section>

          {/* category list, all shown */}
          <section
            aria-label="分类构成"
            className="card mt-3 overflow-hidden pb-2 pt-4"
          >
            <div className="flex items-center justify-between px-4">
              <h2 className="text-footnote font-medium text-[var(--label-3)]">
                分类构成
              </h2>
              <button
                type="button"
                onClick={onOpenBudget}
                className="hit flex items-center text-footnote font-medium text-[var(--accent)]"
                aria-label="去预算页"
              >
                预算
                <ChevronRight size={14} aria-hidden />
              </button>
            </div>
            {overview.isPending ? (
              <div className="space-y-3 px-4 pb-3 pt-4">
                <div className="skeleton h-14 w-full" />
                <div className="skeleton h-14 w-full" />
                <div className="skeleton h-14 w-full" />
              </div>
            ) : data && categoryRows.length === 0 ? (
              <div className="px-4 py-6">
                <p className="text-callout text-[var(--label-2)]">
                  本月还没有支出记录
                </p>
                <button
                  type="button"
                  onClick={onAdd}
                  className="press-scale mt-3 min-h-11 rounded-full bg-[var(--accent)] px-5 py-2.5 text-callout font-semibold text-[var(--on-accent)]"
                >
                  记一笔
                </button>
              </div>
            ) : (
              <ul className="mt-1.5">
                {categoryRows.map((row, idx) => (
                  <CategoryCompositionRow
                    key={row.category}
                    row={row}
                    totalConfirmed={totalConfirmed}
                    capCents={capMap.get(row.category) ?? null}
                    month={month}
                    divider={idx > 0}
                    onOpen={onOpenCategory}
                  />
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
