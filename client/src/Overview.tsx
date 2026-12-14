// 总览 (spec 01): month capsule + big title, 支出/收入/净值 segmented
// metric card with cumulative-vs-last-month chart or daily heatmap, the
// pending-review banner, and the category list that drills into 03.
// Only confirmed transactions count — the numbers come from
// getMonthOverview, which already excludes pending and transfers.

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Plus } from "lucide-react";
import { api, type ApiResponse } from "./api";
import {
  WEEKDAY_LABELS,
  budgetBarColor,
  daysRemainingExcludingToday,
  isCurrentMonth,
  monthTimeProgress,
  daysElapsed,
  daysInMonth,
  fmtMoney,
  monthShort,
  shiftMonth,
  todayDate,
  weekdayOf,
} from "./lib";
import { useTaxonomy } from "./taxonomy";
import { CategoryIcon, KpiMoney, MonthCapsule, Segmented } from "./ui";

type OverviewData = ApiResponse<typeof api, "getMonthOverview">;
type Metric = "expense" | "income" | "net";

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
  const baseline = py(Math.max(min, 0));
  const area =
    current.length > 1
      ? `${line(current, totalDays)} L${px(todayIndex, totalDays).toFixed(1)},${baseline.toFixed(1)} L${px(0, totalDays).toFixed(1)},${baseline.toFixed(1)} Z`
      : "";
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
        <defs>
          <linearGradient id="cumFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.18" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line
            key={f}
            x1={pad}
            x2={W - pad}
            y1={py(min + range * f)}
            y2={py(min + range * f)}
            stroke="var(--border)"
            strokeWidth={0.5}
          />
        ))}
        <text
          x={W - pad}
          y={Math.max(10, py(max) - 3)}
          textAnchor="end"
          fontSize="10"
          fill="var(--dim)"
        >
          {fmtMoney(max)}
        </text>
        {budgetCents ? (
          <line
            x1={pad}
            x2={W - pad}
            y1={py(budgetCents)}
            y2={py(budgetCents)}
            stroke="var(--warn)"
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
        {area ? <path d={area} fill="url(#cumFill)" stroke="none" /> : null}
        {current.length > 1 && (
          <path
            d={line(current, totalDays)}
            fill="none"
            stroke={color}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {current.length >= 1 && lastCur !== undefined && (
          <circle
            cx={px(todayIndex, totalDays)}
            cy={py(lastCur)}
            r={4.5}
            fill={color}
            stroke="var(--surface)"
            strokeWidth={2}
          />
        )}
        {isCurrent && lastCur !== undefined ? (
          <text
            x={Math.min(
              W - pad - 12,
              Math.max(pad + 12, px(todayIndex, totalDays)),
            )}
            y={Math.max(12, py(lastCur) - 12)}
            textAnchor="middle"
            fontSize="11"
            fill="var(--dim)"
          >
            今天
          </text>
        ) : null}
      </svg>
      <div
        className="relative mt-1 h-4 text-xs"
        style={{ color: "var(--tertiary)" }}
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

const HEAT_SHADES = [0, 0.18, 0.38, 0.58, 0.78, 1];

function Heatmap({
  month,
  daily,
  onSelectDay,
}: {
  month: string;
  daily: OverviewData["dailyExpenses"];
  onSelectDay: (date: string) => void;
}) {
  const totalDays = daysInMonth(month);
  const byDate = new Map(daily.map((d) => [d.date, d.totalCents]));
  const max = Math.max(1, ...daily.map((d) => d.totalCents));
  // Monday-first grid (spec 01).
  const leading = (weekdayOf(`${month}-01`) + 6) % 7;
  const today = todayDate();
  // The full calendar always renders; future days of the current month
  // stay visible but faded and untappable.
  const cells: (string | null)[] = [
    ...Array<null>(leading).fill(null),
    ...Array.from({ length: totalDays }, (_, i) =>
      `${month}-${String(i + 1).padStart(2, "0")}`,
    ),
  ];
  const headers = [1, 2, 3, 4, 5, 6, 0].map((i) => WEEKDAY_LABELS[i] ?? "");
  return (
    <div>
      <div className="mb-1 grid grid-cols-7 text-center text-xs" style={{ color: "var(--tertiary)" }}>
        {headers.map((w) => (
          <span key={w}>周{w}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((date, i) => {
          if (date === null) return <span key={`b-${i}`} />;
          const cents = byDate.get(date) ?? 0;
          const isFuture = date > today && month === today.slice(0, 7);
          // Square-root scale: one big day no longer flattens the rest.
          const shade =
            cents <= 0
              ? 0
              : HEAT_SHADES[
                  Math.min(5, Math.max(1, Math.ceil(Math.sqrt(cents / max) * 5)))
                ] ?? 0;
          return (
            <button
              key={date}
              type="button"
              disabled={isFuture}
              aria-label={`${date} 支出 ${fmtMoney(cents)}`}
              onClick={() => onSelectDay(date)}
              className="relative flex aspect-square min-h-0 items-center justify-center overflow-hidden rounded-lg text-xs"
              style={
                date === today
                  ? { boxShadow: "inset 0 0 0 2px var(--accent)" }
                  : undefined
              }
            >
              <span
                aria-hidden
                className="absolute inset-0"
                style={{
                  background: "var(--accent)",
                  opacity: isFuture ? 0 : shade === 0 ? 0.08 : shade,
                }}
              />
              <span
                className="tnum relative"
                style={{
                  color: shade >= 0.58 ? "#fff" : "var(--text)",
                  opacity: isFuture ? 0.35 : 1,
                }}
              >
                {Number.parseInt(date.slice(8), 10)}
              </span>
            </button>
          );
        })}
      </div>
    </div>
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
  const [metric, setMetric] = useState<Metric>("expense");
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

  const data = overview.data;
  const prev = prevOverview.data;
  const elapsed = daysElapsed(month);
  const totalDays = daysInMonth(month);
  const prevTotalDays = daysInMonth(prevMonth);

  const dailyFor = (d: OverviewData | undefined, m: Metric) => {
    if (!d) return [];
    if (m === "expense") return d.dailyExpenses;
    if (m === "income") return d.dailyIncome;
    // net: income − expense per day
    const map = new Map<string, number>();
    for (const x of d.dailyIncome) map.set(x.date, (map.get(x.date) ?? 0) + x.totalCents);
    for (const x of d.dailyExpenses) map.set(x.date, (map.get(x.date) ?? 0) - x.totalCents);
    return [...map.entries()].map(([date, totalCents]) => ({ date, totalCents }));
  };

  const currentCum = useMemo(
    () => cumulativeByDay(dailyFor(data, metric), totalDays, Math.max(0, elapsed)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, metric, totalDays, elapsed],
  );
  const prevCum = useMemo(
    () => cumulativeByDay(dailyFor(prev, metric), prevTotalDays, prevTotalDays),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [prev, metric, prevTotalDays],
  );
  const prevSamePeriod = useMemo(() => {
    const cutoff = Math.min(elapsed, prevTotalDays);
    const arr = cumulativeByDay(dailyFor(prev, metric), prevTotalDays, Math.max(0, cutoff));
    return arr[arr.length - 1] ?? 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prev, metric, prevTotalDays, elapsed]);

  const total =
    metric === "expense"
      ? (data?.totalExpenseCents ?? 0)
      : metric === "income"
        ? (data?.totalIncomeCents ?? 0)
        : (data?.netCashFlowCents ?? 0);
  const diff = total - prevSamePeriod;
  const chartColor =
    metric === "expense" ? "var(--accent)" : "var(--positive)";

  // Zero baseline (first month of data): never claim "多花了全部" —
  // show the daily average instead until a same-period comparison
  // exists (Neon P0-3). With history, the change reads as a capsule:
  // overspend red on a 15% red fill, saved green on 15% green.
  const prevHasData = Boolean(
    prev && (prev.totalIncomeCents !== 0 || prev.totalExpenseCents !== 0),
  );
  const hasBaseline = prevHasData;
  const dailyAverage =
    elapsed > 0 ? Math.round(Math.abs(total) / elapsed) : 0;
  const compareCapsule = (() => {
    if (!prev || elapsed === 0 || !hasBaseline) return null;
    if (diff === 0) {
      return { text: "与上月同期持平", good: null as boolean | null };
    }
    if (metric === "expense") {
      return diff < 0
        ? { text: `比上月同期少花 ${fmtMoney(-diff)}`, good: true }
        : { text: `比上月同期多花 ${fmtMoney(diff)}`, good: false };
    }
    if (metric === "income") {
      return diff > 0
        ? { text: `比上月同期多收 ${fmtMoney(diff)}`, good: true }
        : { text: `比上月同期少收 ${fmtMoney(-diff)}`, good: false };
    }
    return diff > 0
      ? { text: `比上月同期多结余 ${fmtMoney(diff)}`, good: true }
      : { text: `比上月同期少结余 ${fmtMoney(-diff)}`, good: false };
  })();

  const pendingItems = pending.data?.items ?? [];
  const pendingTotal = pendingItems.reduce((s, t) => s + t.amountCents, 0);

  const budgetMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of data?.categoryBudgets ?? []) m.set(b.category, b.limitCents);
    return m;
  }, [data]);

  // Confirmed categories plus categories that only have pending rows
  // this month (e.g. Kids & Education before the Club rows are
  // approved), so a new category is visible in the overview right away.
  const categoryRows = useMemo(() => {
    const rows = new Map<
      string,
      {
        category: string;
        totalCents: number;
        pendingTotalCents: number;
        pendingCount: number;
      }
    >();
    for (const row of data?.byCategory ?? []) {
      rows.set(row.category, {
        category: row.category,
        totalCents: row.totalCents,
        pendingTotalCents: 0,
        pendingCount: 0,
      });
    }
    for (const pendingRow of data?.pendingByCategory ?? []) {
      const cur = rows.get(pendingRow.category) ?? {
        category: pendingRow.category,
        totalCents: 0,
        pendingTotalCents: 0,
        pendingCount: 0,
      };
      cur.pendingTotalCents = pendingRow.totalCents;
      cur.pendingCount = pendingRow.count;
      rows.set(pendingRow.category, cur);
    }
    return [...rows.values()].sort(
      (a, b) =>
        b.totalCents + b.pendingTotalCents -
        (a.totalCents + a.pendingTotalCents),
    );
  }, [data]);

  // Aggregate composition: at most five palette colors on screen,
  // rank 6+ folds into grey 其他 (Neon P1-8).
  const composition = useMemo(() => {
    const confirmed = categoryRows.filter((r) => r.totalCents > 0);
    const totalConfirmed = confirmed.reduce((sum, r) => sum + r.totalCents, 0);
    if (totalConfirmed <= 0) return null;
    const top = confirmed.slice(0, 5).map((r) => ({
      category: r.category,
      label: labelFor(r.category),
      cents: r.totalCents,
      color: metaFor(r.category).color,
    }));
    const restCents = confirmed
      .slice(5)
      .reduce((sum, r) => sum + r.totalCents, 0);
    if (restCents > 0) {
      top.push({
        category: "__other__",
        label: "其他",
        cents: restCents,
        color: "#8E8E93",
      });
    }
    return { segments: top, totalConfirmed };
  }, [categoryRows, labelFor, metaFor]);

  const metricLabel =
    metric === "expense" ? "本月支出" : metric === "income" ? "本月收入" : "本月净现金流";

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <MonthCapsule month={month} onChange={onMonthChange} />
        <button
          type="button"
          aria-label="记一笔"
          onClick={onAdd}
          className="glass press-scale flex h-11 w-11 items-center justify-center rounded-full text-[var(--text)]"
        >
          <Plus size={22} aria-hidden />
        </button>
      </div>

      <h1 className="mt-4 text-[34px] font-bold leading-tight text-[var(--text)]">
        总览
      </h1>

      <div className="mt-4">
        <Segmented
          label="总览指标"
          value={metric}
          onChange={setMetric}
          options={[
            { value: "expense", label: "支出" },
            { value: "income", label: "收入" },
            { value: "net", label: "净值" },
          ]}
        />
      </div>

      {pendingItems.length > 0 && (
        <button
          type="button"
          onClick={onOpenInbox}
          aria-label={`${pendingItems.length} 笔待核实，去审核`}
          className="card press-row mt-3 flex w-full items-center gap-2 px-4 py-3.5 text-left"
        >
          <span
            aria-hidden
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{ background: "var(--accent)" }}
          />
          <span className="flex-1 text-[15px] text-[var(--text)]">
            {pendingItems.length} 笔待核实 ·{" "}
            <span className="tnum">{fmtMoney(pendingTotal)}</span>
          </span>
          <span className="flex items-center font-semibold text-[var(--accent)]">
            审核
            <ChevronRight size={16} aria-hidden />
          </span>
        </button>
      )}

      {/* main card */}
      <section aria-label={metricLabel} className="card mt-3 p-4">
        {overview.isPending ? (
          <div className="space-y-3">
            <div className="skeleton h-5 w-24" />
            <div className="skeleton h-10 w-48" />
            <div className="skeleton h-32 w-full" />
          </div>
        ) : overview.error ? (
          <p role="alert" className="text-sm" style={{ color: "var(--danger-text)" }}>
            本月数据加载失败，切换月份或下拉重试。
          </p>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <p className="text-[15px] text-[var(--dim)]">{metricLabel}</p>
              {metric === "expense" && (
                <div className="w-36">
                  <Segmented
                    label="图表模式"
                    value={mode}
                    onChange={setMode}
                    options={[
                      { value: "cumulative", label: "累计" },
                      { value: "daily", label: "每日" },
                    ]}
                  />
                </div>
              )}
            </div>
            <p
              className="mt-1 text-4xl font-bold tracking-tight"
              style={{
                color:
                  metric === "income" || (metric === "net" && total > 0)
                    ? "var(--income)"
                    : metric === "net" && total < 0
                      ? "var(--expense)"
                      : "var(--text)",
              }}
            >
              <KpiMoney
                cents={total}
                prefix={
                  (metric === "income" && total > 0) ||
                  (metric === "net" && total > 0)
                    ? "+"
                    : ""
                }
              />
            </p>
            {metric === "expense" &&
              (data?.monthlyBudgetCents != null ? (
                (() => {
                  const remaining =
                    data.monthlyBudgetCents - data.totalExpenseCents;
                  if (remaining < 0) {
                    return (
                      <p className="tnum mt-1.5 text-[15px] font-semibold" style={{ color: "var(--expense)" }}>
                        已超月预算 {fmtMoney(-remaining)}
                      </p>
                    );
                  }
                  // Same denominator as the budget page (days left
                  // after today; a future month counts the whole
                  // month, the last day counts as one) so both pages
                  // quote the same daily allowance. A past month has
                  // no "还能花".
                  const daysLeft = isCurrentMonth(month)
                    ? Math.max(1, daysRemainingExcludingToday(month))
                    : daysRemainingExcludingToday(month);
                  if (daysLeft <= 0) return null;
                  return (
                    <p className="tnum mt-1.5 text-[15px] text-[var(--dim)]">
                      每天还能花{" "}
                      <span className="text-[17px] font-bold text-[var(--text)]">
                        {fmtMoney(Math.floor(remaining / daysLeft))}
                      </span>
                      <span> · 还剩 {daysLeft} 天</span>
                    </p>
                  );
                })()
              ) : (
                <p className="mt-1.5 text-[15px] text-[var(--dim)]">
                  设置月预算后，这里显示每天还能花多少。
                  <button
                    type="button"
                    onClick={onOpenBudget}
                    className="ml-1 font-medium text-[var(--accent)]"
                  >
                    去设置
                  </button>
                </p>
              ))}
            {compareCapsule ? (
              <p className="mt-2">
                <span
                  className="tnum inline-flex items-center rounded-full px-2.5 py-1 text-[13px] font-semibold"
                  style={
                    compareCapsule.good === null
                      ? {
                          background: "var(--surface-alt)",
                          color: "var(--dim)",
                        }
                      : {
                          background: `color-mix(in srgb, ${
                            compareCapsule.good ? "var(--positive)" : "var(--expense)"
                          } 15%, transparent)`,
                          color: compareCapsule.good ? "var(--positive)" : "var(--expense)",
                        }
                  }
                >
                  {compareCapsule.text}
                </span>
              </p>
            ) : (
              prev &&
              elapsed > 0 && (
                <p className="tnum mt-1.5 text-[15px] text-[var(--dim)]">
                  本月日均 {fmtMoney(dailyAverage)} · 下月起对比同期
                </p>
              )
            )}
            <div className="mt-4">
              {mode === "cumulative" || metric !== "expense" ? (
                <CumulativeChart
                  month={month}
                  current={currentCum}
                  previous={prevCum}
                  color={chartColor}
                  budgetCents={
                    metric === "expense"
                      ? (data?.monthlyBudgetCents ?? null)
                      : null
                  }
                />
              ) : (
                <Heatmap
                  month={month}
                  daily={data?.dailyExpenses ?? []}
                  onSelectDay={onOpenFlowDay}
                />
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[13px] text-[var(--dim)]">
              {mode === "daily" && metric === "expense" ? (
                <span className="flex items-center gap-1.5">
                  <span>少</span>
                  {[0.18, 0.38, 0.58, 0.78, 1].map((a) => (
                    <span
                      key={a}
                      aria-hidden
                      className="h-3 w-3 rounded-[3px]"
                      style={{
                        background: `color-mix(in srgb, var(--accent) ${Math.round(a * 100)}%, var(--surface-alt))`,
                      }}
                    />
                  ))}
                  <span>多</span>
                  <span className="tnum ml-1">
                    · 单日最高{" "}
                    {fmtMoney(
                      Math.max(
                        0,
                        ...(data?.dailyExpenses ?? []).map((d) => d.totalCents),
                      ),
                    )}
                  </span>
                </span>
              ) : (
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="flex items-center gap-1.5 whitespace-nowrap">
                    <span aria-hidden className="inline-block h-[3px] w-4 rounded" style={{ background: chartColor }} />
                    本月
                  </span>
                  <span className="flex items-center gap-1.5 whitespace-nowrap">
                    <span aria-hidden className="inline-block h-0 w-4 border-t-2 border-dashed" style={{ borderColor: "var(--last-month)" }} />
                    {monthShort(prevMonth)}
                  </span>
                  {metric === "expense" && data?.monthlyBudgetCents ? (
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      <span aria-hidden className="inline-block h-0 w-4 border-t-2 border-dashed" style={{ borderColor: "var(--warn)" }} />
                      月预算
                    </span>
                  ) : null}
                </span>
              )}
              {metric === "expense" &&
                (data?.monthlyBudgetCents != null ? (
                  <span className="tnum whitespace-nowrap">
                    预算 {fmtMoney(data.monthlyBudgetCents)} ·{" "}
                    {data.monthlyBudgetCents - data.totalExpenseCents >= 0
                      ? `剩 ${fmtMoney(data.monthlyBudgetCents - data.totalExpenseCents)}`
                      : `超 ${fmtMoney(data.totalExpenseCents - data.monthlyBudgetCents)}`}
                  </span>
                ) : null)}
            </div>
            {metric === "expense" && composition && (
              <div className="mt-4">
                <div
                  className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full"
                  style={{ background: "var(--surface-alt)" }}
                  role="img"
                  aria-label={`分类构成：${composition.segments
                    .map(
                      (seg) =>
                        `${seg.label} ${((seg.cents / composition.totalConfirmed) * 100).toFixed(1)}%`,
                    )
                    .join("，")}`}
                >
                  {composition.segments.map((seg) => {
                    const drillable = seg.category !== "__other__";
                    const pct =
                      (seg.cents / composition.totalConfirmed) * 100;
                    return (
                      <button
                        key={seg.category}
                        type="button"
                        disabled={!drillable}
                        title={`${seg.label} ${pct.toFixed(1)}%`}
                        aria-label={`${seg.label} ${pct < 1 ? "<1" : Math.round(pct)}%`}
                        onClick={() => {
                          if (drillable) onOpenCategory(seg.category);
                        }}
                        className="h-full min-h-0 shrink-0 rounded-[2px] disabled:cursor-default"
                        style={{
                          width: `${pct}%`,
                          background: seg.color,
                          minWidth: 5,
                        }}
                      />
                    );
                  })}
                </div>
                <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
                  {composition.segments.map((seg) => {
                    const drillable = seg.category !== "__other__";
                    const pct =
                      (seg.cents / composition.totalConfirmed) * 100;
                    return (
                      <li key={seg.category}>
                        <button
                          type="button"
                          disabled={!drillable}
                          title={`${seg.label} ${fmtMoney(seg.cents)}`}
                          onClick={() => {
                            if (drillable) onOpenCategory(seg.category);
                          }}
                          className="press-row flex items-center gap-1.5 rounded-lg px-1 py-0.5 text-xs text-[var(--dim)] disabled:cursor-default"
                        >
                          <span
                            aria-hidden
                            className="h-2 w-2 rounded-full"
                            style={{ background: seg.color }}
                          />
                          {seg.label}
                          <span className="tnum">
                            {pct < 1 ? "<1%" : `${Math.round(pct)}%`}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </>
        )}
      </section>

      {/* categories */}
      <div className="mt-6 flex items-end justify-between px-1">
        <h2 className="text-xl font-bold text-[var(--text)]">分类</h2>
        <button
          type="button"
          onClick={onOpenBudget}
          className="flex items-center text-[15px] text-[var(--accent)]"
          aria-label="去预算页"
        >
          预算
          <ChevronRight size={16} aria-hidden />
        </button>
      </div>
      <section aria-label="分类支出" className="card mt-3 overflow-hidden">
        {overview.isPending && (
          <div className="space-y-3 p-4">
            <div className="skeleton h-14 w-full" />
            <div className="skeleton h-14 w-full" />
            <div className="skeleton h-14 w-full" />
          </div>
        )}
        {data && categoryRows.length === 0 && (
          <p className="px-4 py-6 text-sm text-[var(--dim)]">
            本月还没有支出记录。
          </p>
        )}
        <ul className="ios-list">
          {categoryRows.map((row) => {
            const limit = budgetMap.get(row.category) ?? null;
            return (
              <li key={row.category}>
                <button
                  type="button"
                  onClick={() => onOpenCategory(row.category)}
                  aria-label={`查看 ${labelFor(row.category)} 分类明细${row.pendingCount > 0 ? `，${row.pendingCount} 笔待核实` : ""}`}
                  className="press-row w-full px-4 py-2.5 text-left"
                >
                  <span className="flex items-center gap-3">
                    <CategoryIcon category={row.category} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="flex min-w-0 items-center gap-1.5 text-[15px] font-medium text-[var(--text)]">
                          <span className="truncate">
                            {labelFor(row.category)}
                          </span>
                          {row.pendingCount > 0 && (
                            <span
                              aria-hidden
                              title={`${row.pendingCount} 笔待核实`}
                              className="h-2 w-2 shrink-0 rounded-full bg-[var(--warn)]"
                            />
                          )}
                        </span>
                        <span className="tnum shrink-0 text-[17px] font-semibold text-[var(--text)]">
                          {fmtMoney(row.totalCents)}
                        </span>
                      </span>
                      {limit !== null && (
                        <span
                          className="relative mt-2 block h-1.5 overflow-hidden rounded-full"
                          style={{ background: "var(--surface-alt)" }}
                        >
                          <span
                            className="block h-full rounded-full"
                            style={{
                              width: `${Math.max(0, Math.min(100, (row.totalCents / limit) * 100))}%`,
                              background: budgetBarColor(row.totalCents, limit, row.category),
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
                        </span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
