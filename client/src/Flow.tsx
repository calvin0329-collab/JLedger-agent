// 流水 (spec 04): the month's transactions grouped by day, pending rows
// included and tagged (but excluded from day totals), with merchant /
// line-item search and category + subcategory filter capsules. Tapping a
// row expands the same inline editing the old list had (category,
// subcategory, note, delete).

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Plus, Search, X } from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";

const FIELDS = actionFields<typeof Actions>();
import {
  dayHeading,
  findRefundPairs,
  fmtMoney,
  groupLineItems,
  isToday,
  lineItemMeta,
  monthShort,
  splitLabel,
} from "./lib";
import { useTaxonomy } from "./taxonomy";
import { invalidateTx } from "./queries";
import {
  CategoryChipSelect,
  CategoryIcon,
  ErrorNote,
  SubcategoryPicker,
  type Account,
  type Tx,
} from "./ui";

export type FlowPreset = {
  date?: string | null;
  category?: string;
  subcategory?: string;
  query?: string;
};

function amountText(tx: Tx): string {
  if (tx.type === "expense") return fmtMoney(tx.amountCents);
  if (tx.type === "income") return `+${fmtMoney(tx.amountCents)}`;
  return fmtMoney(tx.amountCents);
}

function FlowRow({
  tx,
  accounts,
  refundPair = false,
}: {
  tx: Tx;
  accounts: Account[];
  refundPair?: boolean;
}) {
  const queryClient = useQueryClient();
  const { labelFor } = useTaxonomy();
  const refresh = () => invalidateTx(queryClient);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(tx.note);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = useMutation({
    mutationFn: async (args: Parameters<typeof api.updateTransaction>[0]) =>
      await api.updateTransaction(args),
    onSuccess: refresh,
    onError: (e) => setError(e instanceof Error ? e.message : "保存失败"),
  });
  const remove = useMutation({
    mutationFn: async () => await api.deleteTransaction({ id: tx.id }),
    onSuccess: refresh,
    onError: (e) => setError(e instanceof Error ? e.message : "删除失败"),
  });

  const sub = splitLabel(tx);
  const detail = sub
    ? `${labelFor(tx.category)} · ${sub}`
    : labelFor(tx.category);
  const account =
    tx.type === "transfer"
      ? [accounts.find((a) => a.id === tx.accountId)?.name, accounts.find((a) => a.id === tx.toAccountId)?.name]
          .filter(Boolean)
          .join(" → ")
      : accounts.find((a) => a.id === tx.accountId)?.name;

  return (
    <li style={refundPair ? { opacity: 0.62 } : undefined}>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${open ? "收起" : "展开"}流水 ${tx.merchant || labelFor(tx.category)}`}
        onClick={() => setOpen((v) => !v)}
        className="press-row flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        <CategoryIcon category={tx.category} size={40} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium text-[var(--text)]">
            {tx.merchant || labelFor(tx.category)}
            {refundPair && (
              <span className="ml-2 text-xs font-medium text-[var(--dim)]">
                已全额退款 · 净额 $0
              </span>
            )}
          </span>
          <span className="mt-0.5 block truncate text-[13px] text-[var(--dim)]">
            {detail}
            {account ? ` · ${account}` : ""}
          </span>
          {tx.note && (
            <span className="mt-0.5 block truncate text-[13px] text-[var(--dim)]">
              {tx.note}
            </span>
          )}
        </span>
        <span className="flex shrink-0 items-center gap-1.5">
          {tx.status === "pending" && (
            <>
              <span
                aria-hidden
                className="h-2 w-2 rounded-full"
                style={{ background: "var(--warn)" }}
              />
              <span className="sr-only">待核实</span>
            </>
          )}
          <span
            className="tnum text-[17px] font-semibold"
            style={{
              color:
                tx.type === "income"
                  ? "var(--income)"
                  : tx.type === "transfer"
                    ? "var(--dim)"
                    : "var(--text)",
            }}
          >
            {amountText(tx)}
          </span>
        </span>
      </button>
      {open && (
        <div className="px-4 pb-3 pl-[68px]">
          <div className="flex flex-wrap items-center gap-2">
            <CategoryChipSelect
              tx={tx}
              ariaLabel={`流水大类 ${tx.merchant || tx.id}`}
              onChange={(category) => update.mutate({ id: tx.id, category })}
            />
            <SubcategoryPicker
              tx={tx}
              onChange={(subcategory) =>
                update.mutate({ id: tx.id, subcategory })
              }
            />
            {confirmingDelete ? (
              <span className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => remove.mutate()}
                  className="rounded-full px-3 py-1.5 text-sm font-medium text-white"
                  style={{ background: "var(--expense)" }}
                >
                  确认删除
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  className="px-1 text-sm text-[var(--dim)]"
                >
                  取消
                </button>
              </span>
            ) : (
              <button
                type="button"
                aria-label={`删除流水 ${tx.merchant || tx.id}`}
                onClick={() => setConfirmingDelete(true)}
                className="px-2 py-1.5 text-sm text-[var(--dim)]"
              >
                删除
              </button>
            )}
          </div>
          <input
            aria-label={`流水备注 ${tx.merchant || tx.id}`}
            value={note}
            placeholder="加备注"
            {...FIELDS.updateTransaction.note}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => {
              if (note !== tx.note) update.mutate({ id: tx.id, note });
            }}
            className="mt-2 w-full rounded-xl border border-transparent bg-transparent px-2 py-1.5 text-sm text-[var(--text)] placeholder:text-[var(--dim)] focus:border-[var(--border)] focus:bg-[var(--surface)]"
          />
          {tx.lineItems.length > 0 && (
            <div className="mt-1 rounded-xl px-3 py-2" style={{ background: "var(--surface-alt)" }}>
              {groupLineItems(tx.lineItems).map((group) => (
                <div
                  key={group.subcategory}
                  className="border-b border-[var(--border)] py-1.5 last:border-b-0"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-sm font-medium text-[var(--dim)]">
                      {group.subcategory}
                    </p>
                    <p className="tnum text-sm text-[var(--dim)]">
                      {fmtMoney(group.subtotal)}
                    </p>
                  </div>
                  <ul className="mt-0.5 space-y-1">
                    {group.items.map((item) => {
                      const meta = lineItemMeta(item);
                      return (
                        <li
                          key={tx.lineItems.indexOf(item)}
                          className="flex items-baseline justify-between gap-3 text-sm"
                        >
                          <span className="min-w-0 text-[var(--text)]">
                            {item.name}
                            {meta && (
                              <span className="ml-2 text-[13px] text-[var(--dim)]">
                                {meta}
                              </span>
                            )}
                          </span>
                          <span className="tnum shrink-0 text-[var(--text)]">
                            {fmtMoney(item.amountCents)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
          <ErrorNote message={error} />
        </div>
      )}
    </li>
  );
}

export function FlowTab({
  month,
  accounts,
  preset,
  focusNonce,
  onAdd,
  onMonthChange,
}: {
  month: string;
  accounts: Account[];
  preset: FlowPreset | null;
  focusNonce: number;
  onAdd: () => void;
  onMonthChange: (month: string) => void;
}) {
  const { subsFor, namesForType, labelFor } = useTaxonomy();
  const allFilterCategories = [
    ...namesForType("expense"),
    ...namesForType("income"),
    ...namesForType("transfer"),
  ];
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [subcategoryFilter, setSubcategoryFilter] = useState("");
  const [dateFilter, setDateFilter] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!preset) return;
    if (preset.date !== undefined) setDateFilter(preset.date);
    if (preset.category !== undefined) setCategoryFilter(preset.category);
    if (preset.subcategory !== undefined)
      setSubcategoryFilter(preset.subcategory);
    if (preset.query !== undefined) {
      setSearch(preset.query);
      if (preset.query) setSearchOpen(true);
    }
  }, [preset]);

  // The bottom search button expands the search field and focuses it;
  // there is no permanent search box (Neon P1-7).
  useEffect(() => {
    if (focusNonce > 0) {
      setSearchOpen(true);
      requestAnimationFrame(() => searchRef.current?.focus());
    }
  }, [focusNonce]);

  const flow = useQuery({
    queryKey: ["flow", month, dateFilter, categoryFilter, subcategoryFilter, search],
    queryFn: () =>
      api.listFlow({
        month,
        date: dateFilter,
        type: null,
        category: categoryFilter === "" ? null : categoryFilter,
        subcategory: subcategoryFilter === "" ? null : subcategoryFilter,
        query: search,
      }),
  });
  const merchantSummary = useQuery({
    queryKey: ["merchantSummary", month],
    queryFn: () => api.getMerchantSummary({ month, query: "" }),
  });
  const { pairedIds } = useMemo(
    () => findRefundPairs(flow.data?.items ?? []),
    [flow.data],
  );

  const groups = useMemo(() => {
    const byDate = new Map<string, Tx[]>();
    for (const tx of flow.data?.items ?? []) {
      const list = byDate.get(tx.date) ?? [];
      list.push(tx);
      byDate.set(tx.date, list);
    }
    return [...byDate.entries()].map(([date, items]) => ({
      date,
      items,
      expenseCents: items
        .filter((t) => t.status === "confirmed" && t.type === "expense")
        .reduce((s, t) => s + t.amountCents, 0),
      incomeCents: items
        .filter((t) => t.status === "confirmed" && t.type === "income")
        .reduce((s, t) => s + t.amountCents, 0),
    }));
  }, [flow.data]);

  const subcategoryOptions = categoryFilter
    ? subsFor(categoryFilter)
    : [];

  const chipCls = (active: boolean) =>
    `rounded-full px-4 py-2 text-sm font-medium ${
      active ? "text-[var(--accent)]" : "text-[var(--text)]"
    }`;
  const chipStyle = (active: boolean) =>
    active
      ? { background: "var(--accent-soft)" }
      : {
          background: "var(--surface)",
          boxShadow: "inset 0 0 0 0.5px var(--card-border)",
        };

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <h1 className="text-[34px] font-bold leading-tight text-[var(--text)]">
          流水
        </h1>
        <button
          type="button"
          aria-label="记一笔"
          onClick={onAdd}
          className="glass press-scale flex h-11 w-11 items-center justify-center rounded-full text-[var(--text)]"
        >
          <Plus size={22} aria-hidden />
        </button>
      </div>

      {searchOpen && (
        <div
          className="mt-4 flex items-center gap-2 rounded-2xl px-3"
          style={{ background: "var(--surface-alt)" }}
        >
          <Search size={18} style={{ color: "var(--tertiary)" }} aria-hidden />
          <input
            ref={searchRef}
            aria-label="搜索商户或物品"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索商户、物品"
            {...FIELDS.listFlow.query}
            className="min-w-0 flex-1 bg-transparent py-2.5 text-[15px] text-[var(--text)] placeholder:text-[var(--tertiary)] focus:outline-none"
          />
          <button
            type="button"
            aria-label="取消搜索"
            onClick={() => {
              setSearch("");
              setSearchOpen(false);
            }}
            className="px-1 text-sm font-medium text-[var(--accent)]"
          >
            取消
          </button>
        </div>
      )}

      <div className="no-scrollbar -mx-4 mt-3 flex items-center gap-2 overflow-x-auto px-4 pb-1">
        <span className="relative inline-flex shrink-0">
          <select
            aria-label="流水月份"
            value={month}
            onChange={(e) => onMonthChange(e.target.value)}
            className={`${chipCls(true)} cursor-pointer appearance-none pr-8`}
            style={chipStyle(true)}
          >
            {Array.from({ length: 12 }, (_, i) => {
              const now = new Date();
              const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
              const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
              return (
                <option key={value} value={value}>
                  {monthShort(value)}
                </option>
              );
            })}
            {!Array.from({ length: 12 }, (_, i) => {
              const now = new Date();
              const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
              return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
            }).includes(month) && <option value={month}>{monthShort(month)}</option>}
          </select>
          <ChevronDown
            size={14}
            aria-hidden
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--accent)]"
          />
        </span>
        {search.trim() !== "" && !searchOpen && (
          <button
            type="button"
            aria-label={`清除商户筛选 ${search.trim()}`}
            onClick={() => setSearch("")}
            className="flex shrink-0 items-center gap-1 rounded-full px-3 py-2 text-sm font-medium text-[var(--accent)]"
            style={{ background: "var(--accent-soft)" }}
          >
            {search.trim()}
            <X size={14} aria-hidden />
          </button>
        )}
        <span className="relative inline-flex shrink-0">
          <select
            aria-label="按大类筛选"
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setSubcategoryFilter("");
            }}
            className={`${chipCls(categoryFilter !== "")} cursor-pointer appearance-none pr-8`}
            style={chipStyle(categoryFilter !== "")}
          >
            <option value="">大类：全部</option>
            {allFilterCategories.map((c) => (
              <option key={c} value={c}>
                {labelFor(c)}
              </option>
            ))}
          </select>
          <ChevronDown
            size={14}
            aria-hidden
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
            style={{ color: categoryFilter !== "" ? "var(--accent)" : "var(--dim)" }}
          />
        </span>
        {categoryFilter !== "" && (
          <button
            type="button"
            aria-label="清除大类筛选"
            onClick={() => {
              setCategoryFilter("");
              setSubcategoryFilter("");
            }}
            className="flex shrink-0 items-center gap-1 rounded-full px-3 py-2 text-sm font-medium text-[var(--accent)]"
            style={{ background: "var(--accent-soft)" }}
          >
            <X size={14} aria-hidden />
            清除大类
          </button>
        )}
        <span className="relative inline-flex shrink-0">
          <select
            aria-label="按小类筛选"
            value={subcategoryFilter}
            disabled={categoryFilter === ""}
            onChange={(e) => setSubcategoryFilter(e.target.value)}
            className={`${chipCls(subcategoryFilter !== "")} cursor-pointer appearance-none pr-8 disabled:opacity-40`}
            style={chipStyle(subcategoryFilter !== "")}
          >
            <option value="">小类</option>
            <option value="__none__">待细分</option>
            {subcategoryOptions.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <ChevronDown
            size={14}
            aria-hidden
            className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
            style={{ color: subcategoryFilter !== "" ? "var(--accent)" : "var(--dim)" }}
          />
        </span>
        {subcategoryFilter !== "" && (
          <button
            type="button"
            aria-label="清除小类筛选"
            onClick={() => setSubcategoryFilter("")}
            className="flex shrink-0 items-center gap-1 rounded-full px-3 py-2 text-sm font-medium text-[var(--accent)]"
            style={{ background: "var(--accent-soft)" }}
          >
            <X size={14} aria-hidden />
            清除小类
          </button>
        )}
        {dateFilter && (
          <button
            type="button"
            aria-label="清除日期筛选"
            onClick={() => setDateFilter(null)}
            className="flex shrink-0 items-center gap-1 rounded-full px-3 py-2 text-sm font-medium text-[var(--accent)]"
            style={{ background: "var(--accent-soft)" }}
          >
            {dateFilter.slice(5)} 当天
            <X size={14} aria-hidden />
          </button>
        )}
      </div>

      {merchantSummary.data && merchantSummary.data.merchants.length > 0 && (
        <section aria-label="商户汇总" className="mt-5">
          <div className="flex items-baseline justify-between gap-3 px-1">
            <h2 className="text-[17px] font-semibold text-[var(--text)]">
              商户汇总
            </h2>
            <p className="text-[13px] text-[var(--dim)]">点卡按商户筛选</p>
          </div>
          <div className="no-scrollbar -mx-4 mt-2.5 flex snap-x gap-2.5 overflow-x-auto scroll-pl-4 px-4 pb-1">
            {merchantSummary.data.merchants.map((m) => {
              // Pending never counts in any statistic: the headline is
              // confirmed spending only; pending is named separately.
              const net = m.monthExpenseCents;
              const count = m.monthCount;
              const active = search.trim() === m.merchant;
              return (
                <button
                  key={m.merchant}
                  type="button"
                  onClick={() => setSearch(active ? "" : m.merchant)}
                  aria-pressed={active}
                  aria-label={`按商户 ${m.merchant} 筛选，本月净支出 ${fmtMoney(net)}，${count} 笔${m.monthPendingCount > 0 ? `，另 ${m.monthPendingCount} 笔待核实未计入` : ""}`}
                  className="card press-scale w-[168px] shrink-0 snap-start p-3.5 text-left"
                  style={
                    active
                      ? {
                          boxShadow:
                            "inset 0 0 0 1.5px var(--accent)",
                        }
                      : undefined
                  }
                >
                  <span className="block truncate text-[15px] font-medium text-[var(--text)]">
                    {m.merchant}
                  </span>
                  <span className="tnum mt-1.5 block text-xl font-bold text-[var(--text)]">
                    {fmtMoney(net)}
                  </span>
                  <span className="tnum mt-1 flex items-center gap-1.5 text-[13px] text-[var(--dim)]">
                    {count} 笔
                    {m.monthPendingCount > 0 && (
                      <>
                        <span
                          aria-hidden
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ background: "var(--warn)" }}
                        />
                        另 {m.monthPendingCount} 笔待核实
                      </>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <div className="mt-5 space-y-6">
        {flow.isPending && (
          <>
            <div className="skeleton h-24 w-full" />
            <div className="skeleton h-24 w-full" />
          </>
        )}
        {flow.error && (
          <p role="alert" className="text-sm" style={{ color: "var(--danger-text)" }}>
            流水加载失败，切换月份或重试。
          </p>
        )}
        {flow.data && groups.length === 0 && (
          <p className="mt-6 text-center text-sm text-[var(--dim)]">
            没有符合条件的流水。
          </p>
        )}
        {groups.map((group) => (
          <section key={group.date} aria-label={`${group.date} 流水`}>
            <div className="flex items-baseline justify-between gap-3 px-4">
              <h2 className="text-[13px] font-semibold uppercase tracking-wide text-[var(--dim)]">
                {dayHeading(group.date)}
                {isToday(group.date) && (
                  <span className="font-normal normal-case tracking-normal">
                    {" "}
                    · 今天
                  </span>
                )}
              </h2>
              <p className="tnum text-[13px] text-[var(--dim)]">
                {group.expenseCents !== 0 && (
                  <>
                    {group.expenseCents < 0 ? "支出净额 " : "支出 "}
                    {fmtMoney(group.expenseCents)}
                  </>
                )}
                {group.incomeCents > 0 && (
                  <span style={{ color: "var(--income)" }}>
                    {group.expenseCents !== 0 ? " · " : ""}收入{" "}
                    {fmtMoney(group.incomeCents)}
                  </span>
                )}
              </p>
            </div>
            <div className="card mt-2 overflow-hidden">
              <ul className="ios-list">
                {group.items.map((tx) => (
                  <FlowRow
                    key={tx.id}
                    tx={tx}
                    accounts={accounts}
                    refundPair={pairedIds.has(tx.id)}
                  />
                ))}
              </ul>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
