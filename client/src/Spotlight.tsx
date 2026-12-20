// Spotlight search: tapping the bottom magnifier raises a floating
// glass search bar over the current page (no tab switch), results
// stream in underneath as you type, and tapping a result opens that
// transaction's detail sheet. Cancel / backdrop tap / Esc drops back
// to exactly where you were.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";

const FIELDS = actionFields<typeof Actions>();
import {
  TAX_SUBCATEGORY,
  dayHeading,
  fmtMoney,
  groupLineItems,
  splitLabel,
  type LineItem,
} from "./lib";
import { useTaxonomy } from "./taxonomy";
import {
  BottomSheet,
  CategoryChipSelect,
  CategoryIcon,
  ErrorNote,
  Money,
  PendingTag,
  SubcategoryPicker,
  type Tx,
} from "./ui";
import { invalidateTx } from "./queries";

const EXIT_MS = 200;

function amountText(tx: Tx): string {
  return tx.type === "income"
    ? `+${fmtMoney(tx.amountCents)}`
    : fmtMoney(tx.amountCents);
}

/** "2026年12月11日 周五" — search spans months and years, so the year
 * always shows (unlike the flow list's same-month headings). */
function fullDayHeading(date: string): string {
  return `${date.slice(0, 4)}年${dayHeading(date)}`;
}

export function SpotlightSearch({
  open,
  onClose,
  onSelect,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (tx: Tx) => void;
}) {
  const { labelFor } = useTaxonomy();
  // `rendered` keeps the overlay mounted through the exit animation;
  // while open it renders in the tap's own commit so the layout-effect
  // focus below still counts as part of the tap and iOS raises the
  // keyboard.
  const [rendered, setRendered] = useState(false);
  const closing = !open && rendered;
  const [query, setQuery] = useState("");
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Mount on open; on close keep rendering for the exit animation,
  // then unmount and clear the query for next time.
  useEffect(() => {
    if (open) {
      setRendered(true);
      return;
    }
    if (!rendered) return;
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const timer = window.setTimeout(
      () => {
        setRendered(false);
        setQuery("");
      },
      reduced ? 0 : EXIT_MS,
    );
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useLayoutEffect(() => {
    if (open) inputRef.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!rendered) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    // Cap the results card to the visual viewport so it never slides
    // under the on-screen keyboard.
    const vv = window.visualViewport;
    const syncViewport = () => {
      if (vv) setViewportHeight(vv.height);
    };
    syncViewport();
    vv?.addEventListener("resize", syncViewport);
    vv?.addEventListener("scroll", syncViewport);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
      vv?.removeEventListener("resize", syncViewport);
      vv?.removeEventListener("scroll", syncViewport);
    };
  }, [rendered]);

  const trimmed = query.trim();
  const results = useQuery({
    queryKey: ["spotlightSearch", trimmed],
    queryFn: () => api.searchTransactions({ query: trimmed }),
    enabled: open && trimmed !== "",
    placeholderData: keepPreviousData,
  });
  const items = trimmed === "" ? [] : (results.data?.items ?? []);
  const showEmpty =
    trimmed !== "" && !results.isFetching && items.length === 0;

  if (!open && !rendered) return null;

  const maxResultsHeight = viewportHeight
    ? Math.max(160, Math.floor(viewportHeight * 0.52))
    : undefined;

  return (
    <div
      className={`spotlight-backdrop fixed inset-0 z-30 ${closing ? "spotlight-closing" : ""}`}
      style={{
        background: "var(--scrim)",
        backdropFilter: "blur(14px) saturate(160%)",
        WebkitBackdropFilter: "blur(14px) saturate(160%)",
      }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="搜索流水"
        className="mx-auto w-full max-w-xl px-4"
        style={{
          paddingTop:
            "calc(var(--twsa-safe-area-inset-top, 0px) + 56px)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`spotlight-bar glass flex items-center gap-2 rounded-full py-1 pl-4 pr-1.5 ${closing ? "spotlight-closing" : ""}`}
        >
          <Search
            size={20}
            aria-hidden
            className="shrink-0 text-[var(--label-2)]"
          />
          <input
            ref={inputRef}
            aria-label="搜索商户或物品"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索商户、物品"
            enterKeyHint="search"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            {...FIELDS.searchTransactions.query}
            className="min-h-11 min-w-0 flex-1 bg-transparent py-2 text-body text-[var(--label)] placeholder:text-[var(--label-3)] focus:outline-none"
          />
          <button
            type="button"
            aria-label="取消搜索"
            onClick={onClose}
            className="press-scale min-h-11 shrink-0 rounded-full px-3 py-2 text-callout font-medium text-[var(--accent)]"
          >
            取消
          </button>
        </div>

        <div
          className={`spotlight-results glass mt-3 overflow-hidden rounded-[var(--r-card)] ${closing ? "spotlight-closing" : ""}`}
        >
          {trimmed === "" ? (
            <p className="px-4 py-5 text-center text-callout text-[var(--label-2)]">
              输入商户名或物品名，全账本搜索
            </p>
          ) : showEmpty ? (
            <p className="px-4 py-5 text-center text-callout text-[var(--label-2)]">
              没有找到"{trimmed}"
            </p>
          ) : (
            <ul
              aria-label="搜索结果"
              className="ios-list overflow-y-auto"
              style={{ maxHeight: maxResultsHeight ?? "52dvh" }}
            >
              {items.map((tx) => {
                const sub = splitLabel(tx);
                const detail = sub
                  ? `${labelFor(tx.category)} · ${sub}`
                  : labelFor(tx.category);
                // When the hit came from a line item rather than the
                // merchant, name the item so the match reads clearly.
                const q = trimmed.toLowerCase();
                const matchedItem = tx.merchant.toLowerCase().includes(q)
                  ? undefined
                  : tx.lineItems.find((i) =>
                      i.name.toLowerCase().includes(q),
                    );
                return (
                  <li key={tx.id}>
                    <button
                      type="button"
                      aria-label={`打开流水 ${tx.merchant || labelFor(tx.category)}，${fullDayHeading(tx.date)}，${amountText(tx)}${tx.status === "pending" ? "，待核实" : ""}`}
                      onClick={() => onSelect(tx)}
                      className="press-row flex min-h-11 w-full items-center gap-3 px-4 py-3 text-left"
                    >
                      <CategoryIcon category={tx.category} size={40} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-body font-medium text-[var(--label)]">
                          {tx.merchant || labelFor(tx.category)}
                          {tx.status === "pending" && <PendingTag />}
                        </span>
                        <span className="mt-0.5 block truncate text-footnote text-[var(--label-2)]">
                          {matchedItem
                            ? `${matchedItem.name} · ${detail}`
                            : detail}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block">
                          <Money
                            cents={tx.amountCents}
                            tier="row"
                            tone={
                              tx.type === "income"
                                ? "income"
                                : tx.type === "transfer"
                                  ? "muted"
                                  : "expense"
                            }
                          />
                        </span>
                        <span className="mt-0.5 block text-footnote text-[var(--label-2)]">
                          {fullDayHeading(tx.date)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

/** Transaction detail — the receipt (design-spec §6.7). Header:
 * merchant, date, total at kpi tier. Line items group by
 * subcategory (group head + subtotal), tax settles last, then the
 * validation line compares Σ明细 with the total (≤1¢ passes).
 * Opened from a subcategory filter, that subcategory's rows are
 * highlighted but the whole receipt still shows. 改分类 and 删除
 * live at the bottom, delete in its own danger group. */
export function TxDetailSheet({
  tx,
  highlightSubcategory,
  onClose,
}: {
  tx: Tx;
  highlightSubcategory?: string;
  onClose: () => void;
}) {
  const { labelFor } = useTaxonomy();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [localTx, setLocalTx] = useState(tx);
  const sub = splitLabel(localTx);
  const detail = sub
    ? `${labelFor(localTx.category)} · ${sub}`
    : labelFor(localTx.category);

  const update = useMutation({
    mutationFn: async (args: Parameters<typeof api.updateTransaction>[0]) =>
      await api.updateTransaction(args),
    onError: (e) =>
      setError(e instanceof Error ? e.message : "保存失败，请重试"),
    onSettled: () => invalidateTx(queryClient),
  });
  const remove = useMutation({
    mutationFn: async () => await api.deleteTransaction({ id: tx.id }),
    onSuccess: () => {
      invalidateTx(queryClient);
      onClose();
    },
    onError: (e) =>
      setError(e instanceof Error ? e.message : "删除失败，请重试"),
  });

  const itemSub = (item: LineItem) => item.subcategory || "未细分";
  // A Dining receipt's HST line carries the meal subcategory like
  // every other line, so tax lines are recognised by name as well as
  // by the 税费 subcategory other categories still use.
  const isTax = (item: LineItem) =>
    item.subcategory === TAX_SUBCATEGORY ||
    /(^|[^a-z])(hst|gst|pst|tps|tvq|tax)([^a-z]|$)/i.test(item.name) ||
    /税费|税金/.test(item.name);
  const sum = (items: LineItem[]) =>
    items.reduce((acc, i) => acc + i.amountCents, 0);
  const taxItems = localTx.lineItems.filter(isTax);
  const taxTotal = sum(taxItems);
  const itemsTotal = sum(localTx.lineItems);
  const diffCents = itemsTotal - localTx.amountCents;
  // Non-tax items grouped by subcategory, receipt order kept inside
  // each group （茶位 settles at the end of its group).
  const groups = groupLineItems(localTx.lineItems.filter((i) => !isTax(i)))
    .map((g) => ({
      subcategory: g.subcategory === "待细分" ? "未细分" : g.subcategory,
      subtotal: g.subtotal,
      items: [
        ...g.items.filter((i) => !i.name.includes("茶位")),
        ...g.items.filter((i) => i.name.includes("茶位")),
      ],
    }));
  const highlightItems = highlightSubcategory
    ? localTx.lineItems.filter((i) => itemSub(i) === highlightSubcategory)
    : [];
  const highlightTotal = sum(highlightItems);

  const qtyText = (item: LineItem): string => {
    if (item.quantity === undefined || item.quantity === 1) return "";
    return item.unitPriceCents !== undefined
      ? `${item.quantity} × ${fmtMoney(item.unitPriceCents)}`
      : `× ${item.quantity}`;
  };
  const rowStyle = (item: LineItem) =>
    highlightSubcategory && itemSub(item) === highlightSubcategory
      ? { background: "var(--accent-soft)" }
      : undefined;

  return (
    <BottomSheet label="流水详情" onClose={onClose}>
      <div className="overflow-y-auto px-4 pb-6">
        <div className="flex items-start gap-3">
          <CategoryIcon category={localTx.category} size={40} />
          <div className="min-w-0 flex-1">
            <p className="text-body font-semibold text-[var(--label)]">
              {localTx.merchant || labelFor(localTx.category)}
              {localTx.status === "pending" && <PendingTag />}
            </p>
            <p className="mt-0.5 truncate text-footnote text-[var(--label-2)]">
              {fullDayHeading(localTx.date)}
              {localTx.time ? ` ${localTx.time}` : ""} · {detail}
              {localTx.lineItems.length > 0
                ? ` · ${localTx.lineItems.length} 项`
                : ""}
            </p>
          </div>
          <Money
            cents={localTx.amountCents}
            tier="kpi"
            tone={
              localTx.type === "income"
                ? "income"
                : localTx.type === "transfer"
                  ? "muted"
                  : "expense"
            }
          />
        </div>

        {highlightSubcategory && highlightItems.length > 0 && (
          <p
            className="tnum mt-3 rounded-full px-3 py-1.5 text-footnote font-medium text-[var(--accent)]"
            style={{ background: "var(--accent-soft)" }}
          >
            已高亮「{highlightSubcategory}」共 <Money cents={highlightTotal} />
          </p>
        )}

        {localTx.lineItems.length > 0 && (
          <div
            className="mt-4 rounded-[var(--r-inset)] px-3.5 py-2"
            style={{ background: "var(--surface-2)" }}
          >
            {groups.map((group) => (
              <div key={group.subcategory} className="py-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-footnote font-semibold text-[var(--label-2)]">
                    {group.subcategory}
                  </p>
                  <Money cents={group.subtotal} tone="muted" />
                </div>
                <ul>
                  {group.items.map((item, i) => {
                    const qty = qtyText(item);
                    return (
                      <li
                        key={`${item.name}-${i}`}
                        className="-mx-2 rounded-lg px-2 py-1"
                        style={rowStyle(item)}
                      >
                        <div className="flex items-baseline justify-between gap-3 text-callout">
                          <span className="min-w-0 text-[var(--label)]">
                            {item.name}
                          </span>
                          <Money cents={item.amountCents} />
                        </div>
                        {qty && (
                          <p className="tnum mt-0.5 text-caption text-[var(--label-2)]">
                            {qty}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}

            {taxItems.length > 0 && (
              <div
                className="-mx-2 flex items-baseline justify-between gap-3 rounded-lg px-2 py-1.5 text-callout"
                style={
                  highlightSubcategory !== undefined &&
                  taxItems.some((i) => itemSub(i) === highlightSubcategory)
                    ? { background: "var(--accent-soft)" }
                    : undefined
                }
              >
                <span className="min-w-0 truncate text-[var(--label-2)]">
                  税费
                  <span className="ml-1.5 text-caption">
                    {[...new Set(taxItems.map((i) => i.name))].join("、")}
                  </span>
                </span>
                <Money cents={taxTotal} />
              </div>
            )}

            {/* validation line (§6.7): ≤1¢ reconciles */}
            <p
              role={Math.abs(diffCents) <= 1 ? undefined : "alert"}
              className="tnum mt-2 pt-2.5 text-footnote"
              style={{
                borderTop: "0.5px solid var(--separator)",
                color:
                  Math.abs(diffCents) <= 1
                    ? "var(--label-2)"
                    : "var(--danger-text)",
              }}
            >
              {Math.abs(diffCents) <= 1 ? (
                <>
                  明细合计 <Money cents={itemsTotal} tone="muted" /> = 总额 ✓
                </>
              ) : (
                <>
                  明细合计 <Money cents={itemsTotal} tone="negative" />
                  ，与总额差{" "}
                  <Money cents={Math.abs(diffCents)} tone="negative" />
                </>
              )}
            </p>
          </div>
        )}

        {localTx.note && (
          <div className="mt-4">
            <p className="text-footnote font-medium text-[var(--label-2)]">备注</p>
            <p className="mt-1 text-callout leading-relaxed text-[var(--label)]">
              {localTx.note}
            </p>
          </div>
        )}

        <ErrorNote message={error} />

        {editing && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <CategoryChipSelect
              tx={localTx}
              ariaLabel={`大类 ${localTx.merchant || localTx.id}`}
              onChange={(category) => {
                setError(null);
                setLocalTx((cur) => ({ ...cur, category }));
                update.mutate({ id: tx.id, category });
              }}
            />
            <SubcategoryPicker
              tx={localTx}
              onChange={(subcategory) => {
                setError(null);
                setLocalTx((cur) => ({ ...cur, subcategory }));
                update.mutate({ id: tx.id, subcategory });
              }}
            />
          </div>
        )}

        <div className="mt-5">
          <button
            type="button"
            aria-expanded={editing}
            onClick={() => setEditing((v) => !v)}
            className="press-scale min-h-11 w-full rounded-full px-5 py-2.5 text-callout font-medium text-[var(--label)]"
            style={{ background: "var(--surface-2)" }}
          >
            改分类
          </button>
        </div>
        <div
          className="mt-3 pt-3"
          style={{ borderTop: "0.5px solid var(--separator)" }}
        >
          {confirmingDelete ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={remove.isPending}
                onClick={() => remove.mutate()}
                className="press-scale min-h-11 flex-1 rounded-full px-5 py-2.5 text-callout font-semibold text-[var(--on-accent)] disabled:opacity-50"
                style={{ background: "var(--danger)" }}
              >
                确认删除
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                className="press-scale min-h-11 rounded-full px-5 py-2.5 text-callout font-medium text-[var(--label)]"
                style={{ background: "var(--surface-2)" }}
              >
                取消
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="press-scale min-h-11 w-full rounded-full px-5 py-2.5 text-callout font-medium"
              style={{ color: "var(--danger-text)" }}
            >
              删除
            </button>
          )}
        </div>
      </div>
    </BottomSheet>
  );
}
