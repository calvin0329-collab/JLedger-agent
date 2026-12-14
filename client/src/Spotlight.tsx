// Spotlight search: tapping the bottom magnifier raises a floating
// glass search bar over the current page (no tab switch), results
// stream in underneath as you type, and tapping a result opens that
// transaction's detail sheet. Cancel / backdrop tap / Esc drops back
// to exactly where you were.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";

const FIELDS = actionFields<typeof Actions>();
import {
  dayHeading,
  fmtMoney,
  groupLineItems,
  lineItemMeta,
  splitLabel,
} from "./lib";
import { useTaxonomy } from "./taxonomy";
import { BottomSheet, CategoryIcon, PendingTag, type Tx } from "./ui";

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
        background: "rgba(0, 0, 0, 0.32)",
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
            className="shrink-0 text-[var(--dim)]"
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
            className="min-w-0 flex-1 bg-transparent py-2 text-[17px] text-[var(--text)] placeholder:text-[var(--tertiary)] focus:outline-none"
          />
          <button
            type="button"
            aria-label="取消搜索"
            onClick={onClose}
            className="press-scale shrink-0 rounded-full px-3 py-2 text-[15px] font-medium text-[var(--accent)]"
          >
            取消
          </button>
        </div>

        <div
          className={`spotlight-results glass mt-3 overflow-hidden rounded-[20px] ${closing ? "spotlight-closing" : ""}`}
        >
          {trimmed === "" ? (
            <p className="px-4 py-5 text-center text-sm text-[var(--dim)]">
              输入商户名或物品名，全账本搜索
            </p>
          ) : showEmpty ? (
            <p className="px-4 py-5 text-center text-sm text-[var(--dim)]">
              没有找到「{trimmed}」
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
                      className="press-row flex w-full items-center gap-3 px-4 py-3 text-left"
                    >
                      <CategoryIcon category={tx.category} size={40} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-medium text-[var(--text)]">
                          {tx.merchant || labelFor(tx.category)}
                          {tx.status === "pending" && <PendingTag />}
                        </span>
                        <span className="mt-0.5 block truncate text-[13px] text-[var(--dim)]">
                          {matchedItem
                            ? `${matchedItem.name} · ${detail}`
                            : detail}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span
                          className="tnum block text-[17px] font-semibold"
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
                        <span className="mt-0.5 block text-[13px] text-[var(--dim)]">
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

/** Read-only transaction detail opened from a Spotlight result: the
 * headline facts plus line items grouped by subcategory. Editing
 * stays in the flow list / inbox. */
export function TxDetailSheet({
  tx,
  onClose,
}: {
  tx: Tx;
  onClose: () => void;
}) {
  const { labelFor } = useTaxonomy();
  const sub = splitLabel(tx);
  const detail = sub
    ? `${labelFor(tx.category)} · ${sub}`
    : labelFor(tx.category);
  return (
    <BottomSheet label="流水详情" onClose={onClose}>
      <div className="overflow-y-auto px-5 pb-6">
        <div className="flex items-center gap-3">
          <CategoryIcon category={tx.category} size={48} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[19px] font-semibold text-[var(--text)]">
              {tx.merchant || labelFor(tx.category)}
              {tx.status === "pending" && <PendingTag />}
            </p>
            <p className="mt-0.5 truncate text-sm text-[var(--dim)]">
              {detail}
            </p>
          </div>
          <p
            className="tnum shrink-0 text-[22px] font-bold"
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
          </p>
        </div>
        <p className="mt-3 text-sm text-[var(--dim)]">
          {fullDayHeading(tx.date)}
          {tx.time ? ` ${tx.time}` : ""}
        </p>
        {tx.note && (
          <p className="mt-1.5 text-sm text-[var(--text)]">{tx.note}</p>
        )}
        {tx.lineItems.length > 0 && (
          <div
            className="mt-4 rounded-2xl px-3.5 py-2"
            style={{ background: "var(--surface-alt)" }}
          >
            {groupLineItems(tx.lineItems).map((group) => (
              <div
                key={group.subcategory}
                className="border-b border-[var(--border)] py-2 last:border-b-0"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm font-medium text-[var(--dim)]">
                    {group.subcategory}
                  </p>
                  <p className="tnum text-sm text-[var(--dim)]">
                    {fmtMoney(group.subtotal)}
                  </p>
                </div>
                <ul className="mt-1 space-y-1">
                  {group.items.map((item, i) => {
                    const meta = lineItemMeta(item);
                    return (
                      <li
                        key={`${item.name}-${i}`}
                        className="flex items-baseline justify-between gap-3 text-[15px]"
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
      </div>
    </BottomSheet>
  );
}
