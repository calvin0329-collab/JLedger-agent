// 预算: total monthly budget ring + per-category caps. Tapping a
// category row opens a half-screen sheet to set its cap (design-review spec:
// big amount, live remaining/overspend trial, quick chips); rows with
// a cap group above unset rows. When no budget is set the page shows
// the unset state — never an invented amount. Writes go through the
// existing setMonthlyBudget / setCategoryBudget actions (sheet saves
// are optimistic with rollback); caps are the standing monthly
// limits, the spending side is the selected month's real confirmed
// overview — pending rows never count.

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type ApiResponse } from "./api";
import {
  budgetBarColor,
  centsToDollarInput,
  dailyAllowance,
  daysInMonth,
  daysRemainingExcludingToday,
  fmtMoney,
  isAheadOfPace,
  isCurrentMonth as isCurrentMonthCheck,
  isFixedBill,
  monthTimeProgress,
  parseDollarsToCents,
} from "./lib";
import { useTaxonomy } from "./taxonomy";
import {
  BottomSheet,
  CategoryIcon,
  ErrorNote,
  Money,
  MonthCapsule,
} from "./ui";
import { invalidateBudget } from "./queries";
import { ChevronRight, Ellipsis, TriangleAlert, X } from "lucide-react";


type OverviewData = ApiResponse<typeof api, "getMonthOverview">;

type BudgetRowData = {
  category: string;
  spent: number;
  cap: number | null;
  count: number;
  pendingTotalCents: number;
  pendingCount: number;
  ratio: number;
};

/** Quick cap chips (dollars): with spending, round up past it
 * ($409 spent -> $450 / $500 / $600); without, plain starter tiers. */
function quickChips(spentCents: number, capCents: number | null): number[] {
  let chips: number[];
  if (spentCents > 0) {
    const spent = spentCents / 100;
    const a = Math.ceil(spent / 50) * 50;
    let b = Math.ceil(spent / 100) * 100;
    if (b <= a) b = a + 50;
    chips = [a, b, b + 100];
  } else {
    chips = [200, 500, 1000];
  }
  if (capCents !== null) {
    const cap = capCents / 100;
    if (Number.isInteger(cap) && !chips.includes(cap)) chips.push(cap);
  }
  return [...new Set(chips)].slice(0, 4);
}

function BudgetRow({
  row,
  label,
  editing,
  capText,
  onCapChange,
  onOpen,
  showTimeMark,
  month,
}: {
  row: BudgetRowData;
  label: string;
  editing: boolean;
  capText: string;
  onCapChange: (text: string) => void;
  onOpen: () => void;
  showTimeMark: boolean;
  month: string;
}) {
  const { metaFor } = useTaxonomy();
  const over = row.cap !== null && row.spent > row.cap;
  const fixed = isFixedBill(row.category);
  const paceGap = isAheadOfPace({
    category: row.category,
    spentCents: row.spent,
    limitCents: row.cap,
    month,
  });
  const pct =
    row.cap !== null && row.cap > 0
      ? Math.round((row.spent / row.cap) * 100)
      : null;
  const pendingNote =
    row.pendingCount > 0 ? (
      <p className="tnum mt-1 text-footnote text-[var(--label-2)]">
        待核实 {row.pendingCount} 笔 · 净额 <Money cents={row.pendingTotalCents} />
        ，放行后计入
      </p>
    ) : null;

  if (editing) {
    return (
      <li className="px-4 py-3">
        <div className="flex items-center gap-3">
          <CategoryIcon category={row.category} size={40} />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3">
              <p className="truncate text-callout font-medium text-[var(--label)]">
                {label}
              </p>
              <span className="flex shrink-0 items-center gap-1">
                <span className="tnum text-callout text-[var(--label-2)]">
                  <Money cents={row.spent} /> /
                </span>
                <input
                  aria-label={`${label} 月度上限`}
                  inputMode="decimal"
                  placeholder="未设"
                  value={capText}
                  onChange={(e) => onCapChange(e.target.value)}
                  className="tnum min-h-11 w-24 rounded-lg border border-transparent px-2 py-1 text-right text-callout text-[var(--label)]"
                  style={{ background: "var(--surface-2)" }}
                />
              </span>
            </div>
            {pendingNote}
          </div>
        </div>
      </li>
    );
  }

  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-label={
          row.cap !== null
            ? `调整 ${label} 月预算上限，本月已花 ${fmtMoney(row.spent)}，上限 ${fmtMoney(row.cap)}${over ? `，已超 ${fmtMoney(row.spent - row.cap)}` : `，剩 ${fmtMoney(row.cap - row.spent)}`}`
            : `设置 ${label} 月预算上限，本月已花 ${fmtMoney(row.spent)}`
        }
        className="press-row flex min-h-11 w-full items-center gap-3 px-4 py-3 text-left"
      >
        <CategoryIcon category={row.category} size={40} />
        <span className="min-w-0 flex-1">
          {row.cap !== null ? (
            <>
              <span className="flex items-baseline justify-between gap-3">
                <span className="truncate text-body font-medium text-[var(--label)]">
                  {label}
                </span>
                <span className="tnum shrink-0 text-footnote text-[var(--label-2)]">
                  <Money cents={row.spent} tier="row" /> /{" "}
                  <Money cents={row.cap} tone="muted" />
                  {pct !== null && ` · ${pct}%`}
                </span>
              </span>
              <span
                className="relative mt-2 block h-1.5 overflow-hidden rounded-full"
                style={{ background: "var(--surface-2)" }}
              >
                <span
                  className="block h-full rounded-full"
                  style={{
                    width: `${Math.max(0, Math.min(100, row.ratio * 100))}%`,
                    background: budgetBarColor(
                      row.spent,
                      row.cap,
                      metaFor(row.category).color,
                    ),
                  }}
                />
                {showTimeMark && !fixed && (
                  <span
                    aria-hidden
                    className="absolute top-0 h-full w-[2px] bg-[var(--progress-tick)]"
                    style={{
                      left: `calc(${monthTimeProgress(month) * 100}% - 1px)`,
                      boxShadow: "var(--progress-tick-shadow)",
                    }}
                  />
                )}
              </span>
              <span className="mt-1.5 block text-footnote">
                {over ? (
                  <span
                    className="inline-flex items-center gap-1 font-semibold"
                    style={{ color: "var(--danger-text)" }}
                  >
                    <TriangleAlert size={14} aria-hidden />
                    超 <Money cents={row.spent - row.cap} tone="negative" />
                  </span>
                ) : fixed ? (
                  <span className="text-[var(--label-2)]">
                    {row.spent >= row.cap * 0.99 ? "已付清" : "未付"}
                  </span>
                ) : paceGap !== null ? (
                  <span
                    className="font-semibold"
                    style={{ color: "var(--status-pending-text)" }}
                  >
                    比时间快 {Math.round(paceGap * 100)}%
                  </span>
                ) : (
                  <span className="text-[var(--label-2)]">
                    剩 <Money cents={row.cap - row.spent} />
                  </span>
                )}
              </span>
            </>
          ) : (
            <>
              <span className="flex items-baseline justify-between gap-3">
                <span className="truncate text-body font-medium text-[var(--label)]">
                  {label}
                </span>
                <Money cents={row.spent} tier="row" />
              </span>
              <span className="mt-0.5 flex items-center justify-between gap-3">
                <span className="tnum truncate text-footnote text-[var(--label-3)]">
                  未设上限
                  {row.count > 0 && ` · ${row.count} 笔`}
                </span>
                <span className="flex shrink-0 items-center text-footnote font-medium text-[var(--accent)]">
                  设置
                  <ChevronRight size={14} aria-hidden />
                </span>
              </span>
            </>
          )}
          {pendingNote}
        </span>
      </button>
    </li>
  );
}

/** Half-screen cap editor: big amount, live trial against this
 * month's confirmed spending, quick chips, remove, and a link into
 * the month's flow for the category. */
function CapSheet({
  row,
  label,
  onClose,
  onSave,
  onRemove,
  onOpenFlow,
}: {
  row: BudgetRowData;
  label: string;
  onClose: () => void;
  onSave: (limitCents: number) => void;
  onRemove: () => void;
  onOpenFlow: () => void;
}) {
  const [text, setText] = useState(
    row.cap === null ? "" : centsToDollarInput(row.cap),
  );
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);
  const parsed = parseDollarsToCents(text);
  const valid = parsed !== null && parsed > 0;
  const remaining = valid ? parsed - row.spent : null;
  const chips = quickChips(row.spent, row.cap);

  function submit() {
    if (!valid) {
      setError("上限要填大于 0 的数字金额");
      inputRef.current?.focus();
      return;
    }
    onSave(parsed);
  }

  return (
    <div
      className="flex flex-col overflow-y-auto px-5 pb-5"
      style={{ minHeight: "min(48dvh, 480px)" }}
    >
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          aria-label="取消"
          onClick={onClose}
          className="press-scale flex h-11 w-11 items-center justify-center rounded-full text-[var(--label-2)]"
          style={{ background: "var(--surface-2)" }}
        >
          <X size={20} aria-hidden />
        </button>
        <p className="flex min-w-0 items-center gap-2 text-body font-semibold text-[var(--label)]">
          <CategoryIcon category={row.category} size={28} />
          <span className="truncate">{label} · 月预算</span>
        </p>
        <button
          type="button"
          onClick={submit}
          disabled={!valid}
          className="press-scale h-11 shrink-0 px-2 text-body font-semibold text-[var(--accent)] disabled:opacity-40"
        >
          完成
        </button>
      </div>

      <div className="mt-6 flex items-baseline justify-center text-hero font-bold leading-none text-[var(--label)]">
        <span aria-hidden>$</span>
        <input
          ref={inputRef}
          aria-label={`${label} 月预算上限金额`}
          inputMode="decimal"
          placeholder="0"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
          }}
          className="tnum bg-transparent text-center font-bold outline-none"
          style={{
            width: `${Math.max(3, text.length + 1)}ch`,
            fontSize: "var(--text-hero)",
            letterSpacing: "-0.02em",
          }}
        />
      </div>
      <p
        role="status"
        className="tnum mt-3 text-center text-callout"
        style={{
          color:
            remaining !== null && remaining < 0
              ? "var(--danger-text)"
              : "var(--label-2)",
        }}
      >
        本月已花 <Money cents={row.spent} />
        {remaining !== null && (
          <>
            {" · "}
            {remaining >= 0 ? "剩余" : "超支"}{" "}
            <Money
              cents={Math.abs(remaining)}
              tone={remaining >= 0 ? "expense" : "negative"}
            />
          </>
        )}
      </p>
      {row.pendingCount > 0 && (
        <p className="tnum mt-1 text-center text-footnote text-[var(--label-2)]">
          待核实 {row.pendingCount} 笔不计入已花
        </p>
      )}
      <ErrorNote message={error} />

      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {chips.map((chip) => {
          const selected = parsed === chip * 100;
          return (
            <button
              key={chip}
              type="button"
              aria-label={`设为 ${fmtMoney(chip * 100)}`}
              aria-pressed={selected}
              onClick={() => {
                setText(String(chip));
                setError(null);
              }}
              className="tnum press-scale min-h-11 rounded-full px-4 py-2 text-callout font-medium"
              style={{
                background: selected
                  ? "var(--accent-soft)"
                  : "var(--surface-2)",
                color: selected ? "var(--accent)" : "var(--label)",
              }}
            >
              <Money cents={chip * 100} />
            </button>
          );
        })}
      </div>

      {row.cap !== null && (
        <button
          type="button"
          onClick={onRemove}
          className="press-scale mx-auto mt-5 min-h-11 px-4 py-2 text-callout font-medium"
          style={{ color: "var(--danger-text)" }}
        >
          移除上限
        </button>
      )}

      <button
        type="button"
        onClick={onOpenFlow}
        aria-label={`查看本月 ${label} 流水，共 ${row.count} 笔`}
        className="press-row mt-auto flex min-h-11 w-full items-center justify-between pt-6 text-callout font-medium text-[var(--accent)]"
      >
        <span className="tnum">查看本月流水 ({row.count}笔)</span>
        <ChevronRight size={16} aria-hidden />
      </button>
    </div>
  );
}

export function BudgetTab({
  month,
  onMonthChange,
  onManage,
  onOpenFlowCategory,
}: {
  month: string;
  onMonthChange: (m: string) => void;
  onManage: () => void;
  onOpenFlowCategory: (category: string) => void;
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
  const [sheetCategory, setSheetCategory] = useState<string | null>(null);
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
  const capsRef = useRef<HTMLDivElement>(null);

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
  const countMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of data?.byCategory ?? []) m.set(r.category, r.count);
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
        count: countMap.get(category) ?? 0,
        pendingTotalCents: pending?.totalCents ?? 0,
        pendingCount: pending?.count ?? 0,
        ratio: cap !== null && cap > 0 ? spent / cap : -1,
      };
    });
    // Used-ratio descending (spec §5.8); uncapped categories last.
    return list.sort((a, b) => b.ratio - a.ratio || b.spent - a.spent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spentMap, countMap, capMap, pendingMap, expenseCategories.join("|")]);

  const setCount = rows.filter((r) => r.cap !== null).length;
  // Grouped once at least one cap exists: capped rows by used ratio
  // (overspend first), uncapped by this month's spending.
  const cappedRows = rows
    .filter((r) => r.cap !== null)
    .sort((a, b) => b.ratio - a.ratio || b.spent - a.spent);
  const uncappedRows = rows
    .filter((r) => r.cap === null)
    .sort((a, b) => b.spent - a.spent);
  const overRows = cappedRows.filter(
    (r) => r.cap !== null && r.spent > r.cap,
  );
  const overExcess = overRows.reduce(
    (sum, r) => sum + (r.spent - (r.cap ?? 0)),
    0,
  );
  const sheetRow =
    sheetCategory === null
      ? null
      : (rows.find((r) => r.category === sheetCategory) ?? null);
  const totalBudget = data?.monthlyBudgetCents ?? null;
  const totalSpent = data?.totalExpenseCents ?? 0;
  const daysLeft = daysRemainingExcludingToday(month);
  const isCurrentMonth = isCurrentMonthCheck(month);
  const showTimeMark = isCurrentMonth;
  const remaining = totalBudget !== null ? totalBudget - totalSpent : null;
  const allowance =
    totalBudget !== null
      ? dailyAllowance(month, totalBudget, totalSpent)
      : null;
  const perDay = allowance?.perDayCents ?? null;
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

  // Sheet save/remove: optimistic on the overview cache (the list
  // behind the sheet moves immediately), rolled back on failure.
  const setCap = useMutation({
    mutationFn: async (vars: {
      category: string;
      limitCents: number | null;
    }) => await api.setCategoryBudget(vars),
    onMutate: async (vars) => {
      await queryClient.cancelQueries({ queryKey: ["overview", month] });
      const previous = queryClient.getQueryData<OverviewData>([
        "overview",
        month,
      ]);
      if (previous) {
        queryClient.setQueryData<OverviewData>(["overview", month], {
          ...previous,
          categoryBudgets: [
            ...previous.categoryBudgets.filter(
              (b) => b.category !== vars.category,
            ),
            ...(vars.limitCents === null
              ? []
              : [{ category: vars.category, limitCents: vars.limitCents }]),
          ],
        });
      }
      return { previous };
    },
    onSuccess: (_data, vars) => {
      setError(null);
      setSavedNote(
        vars.limitCents === null
          ? `${labelFor(vars.category)}上限已移除`
          : `${labelFor(vars.category)}上限已保存`,
      );
    },
    onError: (e, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(["overview", month], context.previous);
      }
      setSavedNote(null);
      setError(
        `保存失败，已恢复原上限。${e instanceof Error ? e.message : ""}`,
      );
    },
    onSettled: () => invalidateBudget(queryClient),
  });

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
              className="glass press-scale flex h-11 w-11 items-center justify-center rounded-full text-[var(--label)]"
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
                  className="press-row min-h-11 w-full rounded-2xl px-3.5 py-2.5 text-left text-callout text-[var(--label)]"
                >
                  编辑月总预算
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => startEditing("caps")}
                  className="press-row min-h-11 w-full rounded-2xl px-3.5 py-2.5 text-left text-callout text-[var(--label)]"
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
                  className="press-row min-h-11 w-full rounded-2xl px-3.5 py-2.5 text-left text-callout text-[var(--label)]"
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
              className="press-scale min-h-11 rounded-full bg-[var(--accent)] px-5 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-50"
            >
              保存
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="glass press-scale min-h-11 rounded-full px-4 py-2.5 text-[var(--label-2)]"
            >
              取消
            </button>
          </span>
        )}
      </div>

      <h1 className="mt-4 text-title-l font-bold leading-tight text-[var(--label)]">
        预算
      </h1>
      <p className="tnum mt-1 text-callout text-[var(--label-2)]">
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
        <p role="status" className="mt-2 text-callout" style={{ color: "var(--label-2)" }}>
          {savedNote}
        </p>
      )}

      {/* total budget card */}
      <section aria-label="月总预算" className="card mt-4 p-4">
        {overview.isPending ? (
          <div className="skeleton h-32 w-full" />
        ) : totalBudget === null && !editing ? (
          <div className="py-1">
            <p className="text-callout text-[var(--label-2)]">
              还没有设置预算
            </p>
            <p className="tnum mt-1.5 text-callout text-[var(--label-2)]">
              本月已花 <Money cents={totalSpent} />
            </p>
            <button
              type="button"
              onClick={() => startEditing("total")}
              className="press-scale mt-4 min-h-11 rounded-full bg-[var(--accent)] px-6 py-2.5 font-semibold text-[var(--on-accent)]"
            >
              设置月预算
            </button>
          </div>
        ) : editing ? (
          <div>
            <label htmlFor="budget-total" className="text-callout text-[var(--label-2)]">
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
              className="tnum mt-1 min-h-11 w-44 rounded-xl border border-transparent px-3 py-2 text-title-2 font-bold text-[var(--label)]" style={{ background: "var(--surface-2)" }}
            />
            <p className="tnum mt-2 text-callout text-[var(--label-2)]">
              本月已花 <Money cents={totalSpent} />
            </p>
          </div>
        ) : (
          <div className="flex items-center gap-4">
            <div className="relative shrink-0" style={{ width: 144, height: 144 }}>
              <svg viewBox="0 0 144 144" className="h-full w-full" role="img" aria-label={`预算已用 ${rawPct}%，${remaining !== null && remaining >= 0 ? `剩余可花 ${fmtMoney(remaining)}` : `已超支 ${fmtMoney(-(remaining ?? 0))}`}`}>
                <circle cx={72} cy={72} r={R} fill="none" stroke="var(--surface-2)" strokeWidth={11} />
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
                    fill="var(--progress-tick)"
                    stroke="var(--ring-tick-stroke)"
                    strokeWidth={1}
                  />
                )}
              </svg>
              <span className="absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
                <span className="tnum text-kpi font-bold text-[var(--label)]">
                  {rawPct}%
                </span>
                <span className="mt-0.5 text-caption text-[var(--label-2)]">
                  已用
                  {showTimeMark
                    ? ` · 时间 ${Math.round(monthTimeProgress(month) * 100)}%`
                    : ""}
                </span>
              </span>
            </div>
            <div className="min-w-0">
              <p className="text-footnote font-medium text-[var(--label-2)]">月总预算</p>
              <p className="mt-0.5">
                <Money cents={totalBudget ?? 0} tier="kpi" />
              </p>
              <p className="tnum mt-1.5 text-callout text-[var(--label-2)]">
                已花 <Money cents={totalSpent} />
              </p>
              {remaining !== null && (
                <p className="tnum mt-1 text-callout text-[var(--label-2)]">
                  {remaining >= 0 ? (
                    <>
                      剩余 <Money cents={remaining} />
                    </>
                  ) : (
                    <>
                      已超{" "}
                      <Money cents={-remaining} tone="negative" />
                    </>
                  )}
                </p>
              )}
              {perDay !== null && (
                <p className="mt-1 text-callout text-[var(--label)]">
                  每天还能花 <Money cents={perDay} />
                </p>
              )}
            </div>
          </div>
        )}
        {!editing && overRows.length > 0 && (
          <p
            role="status"
            className="tnum mt-4 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-footnote font-semibold"
            style={{
              background: "color-mix(in srgb, var(--danger) 12%, transparent)",
              color: "var(--danger-text)",
            }}
          >
            <TriangleAlert size={14} aria-hidden />
            {overRows.length} 个分类已超支 · 超 <Money cents={overExcess} />
          </p>
        )}
      </section>

      {sumMismatch && (
        <p role="status" className="mt-3 px-1 text-callout" style={{ color: "var(--status-pending-text)" }}>
          各类上限合计 <Money cents={capsSum} />，与月总预算 <Money cents={editTotal ?? 0} /> 差{" "}
          <Money cents={Math.abs(capsSum - (editTotal ?? 0))} />，保存后按各自数字生效。
        </p>
      )}
      <ErrorNote message={error} />

      {/* category caps: grouped once a cap exists, every row taps
          into the cap sheet (bulk editing keeps inline inputs) */}
      <div className="mt-6 flex items-end justify-between px-1">
        <h2 className="text-title-2 font-bold text-[var(--label)]">分类上限</h2>
        <p className="text-callout text-[var(--accent)]">
          {setCount} / {expenseCategories.length} 类已设
        </p>
      </div>
      <div ref={capsRef} className="scroll-mt-4">
        {overview.isPending ? (
          <section aria-label="分类上限" className="card mt-3 overflow-hidden">
            <div className="space-y-3 p-4">
              <div className="skeleton h-14 w-full" />
              <div className="skeleton h-14 w-full" />
            </div>
          </section>
        ) : (
          (
            setCount > 0
              ? [
                  { title: "已设预算", groupRows: cappedRows },
                  { title: "未设上限", groupRows: uncappedRows },
                ]
              : [{ title: null, groupRows: uncappedRows }]
          )
            .filter((g) => g.groupRows.length > 0)
            .map((group) => (
              <div key={group.title ?? "all"}>
                {group.title && (
                  <h3 className="mt-5 px-1 text-callout font-semibold text-[var(--label-2)]">
                    {group.title}
                  </h3>
                )}
                <section
                  aria-label={group.title ?? "分类上限"}
                  className="card mt-2 overflow-hidden"
                >
                  <ul className="ios-list">
                    {group.groupRows.map((row) => (
                      <BudgetRow
                        key={row.category}
                        row={row}
                        label={labelFor(row.category)}
                        editing={editing}
                        capText={capTexts[row.category] ?? ""}
                        onCapChange={(text) =>
                          setCapTexts((prev) => ({
                            ...prev,
                            [row.category]: text,
                          }))
                        }
                        onOpen={() => {
                          setSavedNote(null);
                          setError(null);
                          setSheetCategory(row.category);
                        }}
                        showTimeMark={showTimeMark}
                        month={month}
                      />
                    ))}
                  </ul>
                </section>
              </div>
            ))
        )}
      </div>
      {editing && (
        <p className="mt-3 px-1 text-footnote text-[var(--label-2)]">
          上限留空 = 清除该类上限。改完点右上角「保存」。
        </p>
      )}

      {sheetRow && (
        <BottomSheet
          label={`${labelFor(sheetRow.category)} 月预算`}
          onClose={() => setSheetCategory(null)}
        >
          <CapSheet
            key={sheetRow.category}
            row={sheetRow}
            label={labelFor(sheetRow.category)}
            onClose={() => setSheetCategory(null)}
            onSave={(limitCents) => {
              setSheetCategory(null);
              setCap.mutate({ category: sheetRow.category, limitCents });
            }}
            onRemove={() => {
              setSheetCategory(null);
              setCap.mutate({ category: sheetRow.category, limitCents: null });
            }}
            onOpenFlow={() => {
              setSheetCategory(null);
              onOpenFlowCategory(sheetRow.category);
            }}
          />
        </BottomSheet>
      )}

    </div>
  );
}
