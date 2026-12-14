// 预算 (spec 05): total monthly budget ring + per-category caps sorted by
// used ratio (over-budget first). When no budget is set the page shows
// the unset state with an edit entry — never an invented amount.
// Editing writes through the existing setMonthlyBudget /
// setCategoryBudget actions; caps are the standing monthly limits, the
// spending side always comes from the selected month's real overview.

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import {
  budgetBarColor,
  isBudgetPaidOff,
  centsToDollarInput,
  daysInMonth,
  daysRemainingExcludingToday,
  fmtMoney,
  isCurrentMonth as isCurrentMonthCheck,
  monthTimeProgress,
  parseDollarsToCents,
} from "./lib";
import { useTaxonomy } from "./taxonomy";
import { CategoryIcon, ErrorNote, KpiMoney, MonthCapsule } from "./ui";
import { invalidateBudget } from "./queries";
import { Ellipsis } from "lucide-react";

export function BudgetTab({
  month,
  onMonthChange,
  onManage,
}: {
  month: string;
  onMonthChange: (m: string) => void;
  onManage: () => void;
}) {
  const queryClient = useQueryClient();
  const { namesForType, labelFor } = useTaxonomy();
  const expenseCategories = namesForType("expense");
  const [editing, setEditing] = useState(false);
  const [totalText, setTotalText] = useState("");
  const [capTexts, setCapTexts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);
  const [editFocus, setEditFocus] = useState<"total" | "caps">("total");
  const totalInputRef = useRef<HTMLInputElement>(null);
  const capsRef = useRef<HTMLElement>(null);

  const overview = useQuery({
    queryKey: ["overview", month],
    queryFn: () => api.getMonthOverview({ month }),
  });
  const data = overview.data;

  const spentMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of data?.byCategory ?? []) m.set(r.category, r.totalCents);
    return m;
  }, [data]);
  const capMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of data?.categoryBudgets ?? []) m.set(b.category, b.limitCents);
    return m;
  }, [data]);
  const pendingMap = useMemo(() => {
    const m = new Map<string, { totalCents: number; count: number }>();
    for (const p of data?.pendingByCategory ?? []) {
      m.set(p.category, { totalCents: p.totalCents, count: p.count });
    }
    return m;
  }, [data]);

  const rows = useMemo(() => {
    const list = expenseCategories.map((category) => {
      const spent = spentMap.get(category) ?? 0;
      const cap = capMap.get(category) ?? null;
      const pending = pendingMap.get(category);
      return {
        category,
        spent,
        cap,
        pendingTotalCents: pending?.totalCents ?? 0,
        pendingCount: pending?.count ?? 0,
        ratio: cap !== null && cap > 0 ? spent / cap : -1,
      };
    });
    // Used-ratio descending (spec §5.8); uncapped categories last.
    return list.sort((a, b) => b.ratio - a.ratio || b.spent - a.spent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spentMap, capMap, pendingMap, expenseCategories.join("|")]);

  const setCount = rows.filter((r) => r.cap !== null).length;
  const totalBudget = data?.monthlyBudgetCents ?? null;
  const totalSpent = data?.totalExpenseCents ?? 0;
  const daysLeft = daysRemainingExcludingToday(month);
  const isCurrentMonth = isCurrentMonthCheck(month);
  const showTimeMark = isCurrentMonth;
  const remaining = totalBudget !== null ? totalBudget - totalSpent : null;
  const perDay =
    remaining !== null && daysLeft > 0
      ? Math.floor(Math.max(0, remaining) / daysLeft)
      : null;
  // Ring stroke clamps at full; the printed percentage never does —
  // overspending 150% must read 150%, not 100%.
  const rawPct =
    totalBudget !== null && totalBudget > 0
      ? Math.round((totalSpent / totalBudget) * 100)
      : 0;
  const usedPct =
    totalBudget !== null && totalBudget > 0
      ? Math.max(0, Math.min(1, totalSpent / totalBudget))
      : 0;

  const save = useMutation({
    mutationFn: async () => {
      const totalCents =
        totalText.trim() === "" ? null : parseDollarsToCents(totalText);
      if (totalText.trim() !== "" && (totalCents === null || totalCents <= 0)) {
        throw new Error("月总预算要填数字金额，或留空清除");
      }
      await api.setMonthlyBudget({ amountCents: totalCents });
      for (const category of expenseCategories) {
        const text = (capTexts[category] ?? "").trim();
        const current = capMap.get(category) ?? null;
        if (text === "") {
          if (current !== null) {
            await api.setCategoryBudget({ category, limitCents: null });
          }
          continue;
        }
        const cents = parseDollarsToCents(text);
        if (cents === null || cents <= 0) {
          throw new Error(`${labelFor(category)} 的上限要填数字金额，或留空清除`);
        }
        if (cents !== current) {
          await api.setCategoryBudget({ category, limitCents: cents });
        }
      }
    },
    onSuccess: () => {
      invalidateBudget(queryClient);
      setEditing(false);
      setError(null);
      setSavedNote("预算已保存");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "保存失败"),
  });

  function startEditing(focus: "total" | "caps" = "total") {
    setEditFocus(focus);
    setMenuOpen(false);
    setTotalText(
      totalBudget === null ? "" : centsToDollarInput(totalBudget),
    );
    const texts: Record<string, string> = {};
    for (const category of expenseCategories) {
      const cap = capMap.get(category);
      texts[category] = cap === undefined ? "" : centsToDollarInput(cap);
    }
    setCapTexts(texts);
    setError(null);
    setSavedNote(null);
    setEditing(true);
  }

  useEffect(() => {
    if (!editing) return;
    if (editFocus === "total") {
      totalInputRef.current?.focus();
    } else {
      capsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [editing, editFocus]);

  const capsSum = expenseCategories.reduce((s, c) => {
    const cents = parseDollarsToCents(capTexts[c] ?? "");
    return s + (cents ?? 0);
  }, 0);
  const editTotal = parseDollarsToCents(totalText);
  const sumMismatch =
    editing && editTotal !== null && editTotal > 0 && capsSum > 0 && capsSum !== editTotal;

  // Ring geometry
  const R = 60;
  const CIRC = 2 * Math.PI * R;

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <MonthCapsule month={month} onChange={onMonthChange} />
        {!editing ? (
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              aria-label="预算管理菜单"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              onClick={() => setMenuOpen((v) => !v)}
              className="glass press-scale flex h-11 w-11 items-center justify-center rounded-full text-[var(--text)]"
            >
              <Ellipsis size={22} strokeWidth={2} aria-hidden />
            </button>
            {menuOpen && (
              <div
                role="menu"
                aria-label="预算管理"
                className="glass absolute right-0 top-full z-30 mt-2 w-52 overflow-hidden rounded-[20px] p-1.5"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => startEditing("total")}
                  className="press-row w-full rounded-2xl px-3.5 py-2.5 text-left text-[15px] text-[var(--text)]"
                >
                  编辑月总预算
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => startEditing("caps")}
                  className="press-row w-full rounded-2xl px-3.5 py-2.5 text-left text-[15px] text-[var(--text)]"
                >
                  调整分类上限
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    onManage();
                  }}
                  className="press-row w-full rounded-2xl px-3.5 py-2.5 text-left text-[15px] text-[var(--text)]"
                >
                  管理分类
                </button>
              </div>
            )}
          </div>
        ) : (
          <span className="flex gap-2">
            <button
              type="button"
              disabled={save.isPending}
              onClick={() => save.mutate()}
              className="press-scale rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-50"
            >
              保存
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="glass press-scale rounded-full px-4 py-2.5 text-[var(--dim)]"
            >
              取消
            </button>
          </span>
        )}
      </div>

      <h1 className="mt-4 text-[34px] font-bold leading-tight text-[var(--text)]">
        预算
      </h1>
      <p className="tnum mt-1 text-[15px] text-[var(--dim)]">
        {isCurrentMonth
          ? daysLeft > 0
            ? `本月剩余 ${daysLeft} 天`
            : "本月最后一天"
          : daysLeft === 0
            ? "已结束"
            : `尚未开始 · 共 ${daysInMonth(month)} 天`}
        {setCount > 0 &&
          ` · ${setCount} / ${expenseCategories.length} 类已设上限`}
      </p>
      {savedNote && (
        <p role="status" className="mt-2 text-sm" style={{ color: "var(--positive)" }}>
          {savedNote}
        </p>
      )}

      {/* total budget card */}
      <section aria-label="月总预算" className="card mt-4 p-4">
        {overview.isPending ? (
          <div className="skeleton h-32 w-full" />
        ) : totalBudget === null && !editing ? (
          <div className="py-1">
            <p className="text-[13px] font-medium text-[var(--dim)]">
              本月已花
            </p>
            <p className="mt-1 text-4xl font-bold tracking-tight text-[var(--text)]">
              <KpiMoney cents={totalSpent} />
            </p>
            <p className="mt-1.5 text-sm text-[var(--dim)]">
              月总预算未设置。设好后这里显示剩余可花和每天可花。
            </p>
            <button
              type="button"
              onClick={() => startEditing("total")}
              className="press-scale mt-4 rounded-full bg-[var(--accent)] px-6 py-2.5 font-semibold text-[var(--on-accent)]"
            >
              设置月总预算
            </button>
          </div>
        ) : editing ? (
          <div>
            <label htmlFor="budget-total" className="text-[15px] text-[var(--dim)]">
              月总预算 (CAD)
            </label>
            <input
              ref={totalInputRef}
              id="budget-total"
              aria-label="月总预算 (CAD)"
              inputMode="decimal"
              placeholder="未设置"
              value={totalText}
              onChange={(e) => setTotalText(e.target.value)}
              className="tnum mt-1 w-44 rounded-xl border border-transparent px-3 py-2 text-xl font-bold text-[var(--text)]" style={{ background: "var(--surface-alt)" }}
            />
            <p className="tnum mt-2 text-sm text-[var(--dim)]">
              本月已花 {fmtMoney(totalSpent)}
            </p>
          </div>
        ) : (
          <div className="flex items-center gap-4">
            <div className="relative shrink-0" style={{ width: 144, height: 144 }}>
              <svg viewBox="0 0 144 144" className="h-full w-full" role="img" aria-label={`预算已用 ${rawPct}%，${remaining !== null && remaining >= 0 ? `剩余可花 ${fmtMoney(remaining)}` : `已超支 ${fmtMoney(-(remaining ?? 0))}`}`}>
                <circle cx={72} cy={72} r={R} fill="none" stroke="var(--surface-alt)" strokeWidth={11} />
                <circle
                  cx={72}
                  cy={72}
                  r={R}
                  fill="none"
                  stroke={budgetBarColor(totalSpent, totalBudget ?? 0)}
                  strokeWidth={11}
                  strokeLinecap="round"
                  strokeDasharray={CIRC}
                  strokeDashoffset={CIRC * (1 - usedPct)}
                  transform="rotate(-90 72 72)"
                />
                {/* today on the ring track — current month only */}
                {showTimeMark && (
                  <circle
                    cx={72 + R * Math.cos((-90 + monthTimeProgress(month) * 360) * (Math.PI / 180))}
                    cy={72 + R * Math.sin((-90 + monthTimeProgress(month) * 360) * (Math.PI / 180))}
                    r={4}
                    fill="#fff"
                    stroke="rgba(0,0,0,0.35)"
                    strokeWidth={1}
                  />
                )}
              </svg>
              <span className="absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
                <span className="text-xs text-[var(--dim)]">
                  {remaining !== null && remaining >= 0 ? "剩余可花" : "已超支"}
                </span>
                <span
                  className={`mt-0.5 font-bold leading-tight ${
                    Math.abs(remaining ?? 0) >= 1000000
                      ? "text-[17px]"
                      : "text-[21px]"
                  }`}
                  style={{
                    color:
                      remaining !== null && remaining < 0
                        ? "var(--expense)"
                        : "var(--text)",
                  }}
                >
                  <KpiMoney cents={Math.abs(remaining ?? 0)} />
                </span>
                <span
                  className="tnum mt-1.5 rounded-full px-2 py-0.5 text-xs font-semibold"
                  style={{
                    background: `color-mix(in srgb, ${budgetBarColor(totalSpent, totalBudget ?? 0)} 15%, transparent)`,
                    color: budgetBarColor(totalSpent, totalBudget ?? 0),
                  }}
                >
                  已用 {rawPct}%
                  {showTimeMark
                    ? ` · 时间 ${Math.round(monthTimeProgress(month) * 100)}%`
                    : ""}
                </span>
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-[var(--dim)]">月总预算</p>
              <p className="mt-0.5 text-[28px] font-bold leading-tight text-[var(--text)]">
                <KpiMoney cents={totalBudget ?? 0} />
              </p>
              <p className="tnum mt-1.5 text-[15px] text-[var(--dim)]">
                已花 {fmtMoney(totalSpent)}
              </p>
              {perDay !== null && (
                <p className="mt-1 text-[15px] text-[var(--text)]">
                  每天可花{" "}
                  <span className="tnum font-bold">{fmtMoney(perDay)}</span>
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {sumMismatch && (
        <p role="status" className="mt-3 px-1 text-sm" style={{ color: "var(--warn-text)" }}>
          各类上限合计 {fmtMoney(capsSum)}，与月总预算 {fmtMoney(editTotal ?? 0)} 差{" "}
          {fmtMoney(Math.abs(capsSum - (editTotal ?? 0)))}，保存后按各自数字生效。
        </p>
      )}
      <ErrorNote message={error} />

      {/* category caps */}
      <div className="mt-6 flex items-end justify-between px-1">
        <h2 className="text-xl font-bold text-[var(--text)]">分类上限</h2>
        <p className="text-[15px] text-[var(--accent)]">
          {setCount} / {expenseCategories.length} 类已设
        </p>
      </div>
      <section ref={capsRef} aria-label="分类上限" className="card mt-3 scroll-mt-4 overflow-hidden">
        {overview.isPending ? (
          <div className="space-y-3 p-4">
            <div className="skeleton h-14 w-full" />
            <div className="skeleton h-14 w-full" />
          </div>
        ) : (
          <ul className="ios-list">
            {rows.map((row) => (
              <li key={row.category} className="px-4 py-3">
                <div className="flex items-center gap-3">
                  <CategoryIcon category={row.category} size={40} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="truncate text-[15px] font-medium text-[var(--text)]">
                        {labelFor(row.category)}
                      </p>
                      {editing ? (
                        <span className="flex shrink-0 items-center gap-1">
                          <span className="tnum text-sm text-[var(--dim)]">
                            {fmtMoney(row.spent)} /
                          </span>
                          <input
                            aria-label={`${labelFor(row.category)} 月度上限`}
                            inputMode="decimal"
                            placeholder="未设"
                            value={capTexts[row.category] ?? ""}
                            onChange={(e) =>
                              setCapTexts((prev) => ({
                                ...prev,
                                [row.category]: e.target.value,
                              }))
                            }
                            className="tnum w-24 rounded-lg border border-transparent px-2 py-1 text-right text-[15px] text-[var(--text)]" style={{ background: "var(--surface-alt)" }}
                          />
                        </span>
                      ) : (
                        <p className="tnum shrink-0 text-[14px] text-[var(--text)]">
                          <span className="font-semibold">{fmtMoney(row.spent)}</span>
                          <span className="text-[var(--dim)]">
                            {" / "}
                            {row.cap !== null
                              ? row.cap % 100 === 0
                                ? `$${(row.cap / 100).toLocaleString("en-CA")}`
                                : fmtMoney(row.cap)
                              : "未设上限"}
                          </span>
                        </p>
                      )}
                    </div>
                    {row.cap !== null && !editing && (
                      <>
                        <div
                          className="relative mt-2 h-1.5 overflow-hidden rounded-full"
                          style={{ background: "var(--surface-alt)" }}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(0, Math.min(100, row.ratio * 100))}%`,
                              background: budgetBarColor(row.spent, row.cap, row.category),
                            }}
                          />
                          {showTimeMark && (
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
                        <p
                          className="mt-1.5 text-[13px]"
                          style={{
                            color:
                              row.spent > row.cap
                                ? "var(--danger-text)"
                                : isBudgetPaidOff(row.category, row.spent, row.cap)
                                  ? "var(--positive)"
                                  : "var(--dim)",
                          }}
                        >
                          {row.spent > row.cap
                            ? `超支 ${fmtMoney(row.spent - row.cap)}`
                            : isBudgetPaidOff(row.category, row.spent, row.cap)
                              ? "已付清"
                              : `剩 ${fmtMoney(row.cap - row.spent)}`}
                        </p>
                      </>
                    )}
                    {!editing && row.pendingCount > 0 && (
                      <p className="tnum mt-1 text-[13px] text-[var(--dim)]">
                        待核实 {row.pendingCount} 笔 · 净额{" "}
                        {fmtMoney(row.pendingTotalCents)}，放行后计入
                      </p>
                    )}
                    {row.cap === null &&
                      !editing &&
                      row.spent === 0 &&
                      row.pendingCount === 0 && (
                        <p className="mt-1 text-[13px] text-[var(--dim)]">本月暂无支出</p>
                      )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {editing && (
        <p className="mt-3 px-1 text-[13px] text-[var(--dim)]">
          上限留空 = 清除该类上限。改完点右上角「保存」。
        </p>
      )}

    </div>
  );
}
