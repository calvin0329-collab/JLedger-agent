// 收件箱 (design-spec §6.2): pending transactions as receipt cards —
// the first expanded, the rest collapsed rows — 2:1 改分类/放行入账
// buttons, delete via left-swipe or the card's … menu, approve-all
// at the list bottom behind an action sheet (mismatched and
// proposal rows never take part), and a 5-second undo toast after
// each approval. Pending rows count in no statistic anywhere.

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import {
  Check,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  Trash2,
} from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

const FIELDS = actionFields<typeof Actions>();
import {
  TAX_SUBCATEGORY,
  categoryLabel,
  findRefundPairs,
  groupLineItems,
  lineItemMeta,
  splitLabel,
  type RefundPair,
} from "./lib";
import { useTaxonomy } from "./taxonomy";
import {
  invalidatePendingEdit,
  invalidateProposals,
  invalidateTaxonomy,
  invalidateTx,
} from "./queries";
import {
  CategoryChipSelect,
  CategoryIcon,
  ErrorNote,
  Money,
  BottomSheet,
  Segmented,
  SubcategoryPicker,
  type Tx,
} from "./ui";

function itemGroups(tx: Tx) {
  return groupLineItems(tx.lineItems);
}

function dateLine(tx: Tx): string {
  const [, m = "", d = ""] = tx.date.split("-");
  const base = `${Number.parseInt(m, 10)}月${Number.parseInt(d, 10)}日`;
  const parts = [tx.time ? `${base} ${tx.time}` : base];
  if (tx.lineItems.length > 0) parts.push(`${tx.lineItems.length} 项`);
  return parts.join(" · ");
}

/** Stored suggestion notes from before the pure-Chinese rename may
 * still name a category in English (or carry a retired parenthetical).
 * The stored row is never rewritten — only its display is cleaned. */
function cleanSuggestionNote(note: string): string {
  return note
    .replace(/（按明细细分[^）]*）/g, "")
    .replace(/Kids & Education/g, "育儿教育")
    .replace(/Utilities & Subs/g, "账单与订阅")
    .replace(/\bDining\b/g, "餐饮")
    .replace(/\bGroceries\b/g, "买菜")
    .replace(/\bHousing\b/g, "居住")
    .replace(/\bTransport\b/g, "交通")
    .replace(/\bShopping\b/g, "购物")
    .replace(/\bHealth\b/g, "医疗")
    .replace(/\bTravel\b/g, "旅行")
    .replace(/\bEntertainment\b/g, "娱乐")
    .replace(/\bUncategorized\b/g, "未分类")
    .trim();
}

function hasMismatch(tx: Tx): boolean {
  return (
    tx.lineItems.length > 0 &&
    tx.lineItems.reduce((sum, i) => sum + i.amountCents, 0) !== tx.amountCents
  );
}

/** Rows approve-all must skip (§6.2): detail mismatch or a riding
 * new-category/subcategory proposal — those need eyes on them. */
function needsReview(tx: Tx): boolean {
  return hasMismatch(tx) || Boolean(tx.proposedCategory || tx.proposedSubcategory);
}

/** Optimistic inbox actions (approve / swipe-approve / delete / undo /
 * category edits): the card leaves or updates the moment the user acts,
 * a failed save rolls just that row back and surfaces a notice, and
 * reconciliation refetches only when the last in-flight inbox action
 * settles — otherwise a refetch started by an earlier approval could
 * return before a later one lands on the server and bounce its card
 * back into the list (double-card jump). All inbox mutations share
 * one mutation key so `isMutating` can count them. */
const INBOX_ACTION_KEY = ["inbox-action"] as const;

type PendingData = ApiResponse<typeof api, "listPending">;
type PendingTx = PendingData["items"][number];

function settleInbox(
  queryClient: QueryClient,
  invalidate: (qc: QueryClient) => void,
): void {
  if (
    queryClient.isMutating({ mutationKey: [...INBOX_ACTION_KEY] }) === 1
  ) {
    invalidate(queryClient);
  }
}

/** Cancel any in-flight refetch of a list (so it cannot overwrite the
 * optimistic state with stale rows) and snapshot it for rollback. */
async function snapshotList<T extends { id: number }>(
  queryClient: QueryClient,
  key: string,
): Promise<{ items: T[] } | undefined> {
  await queryClient.cancelQueries({ queryKey: [key] });
  return queryClient.getQueryData<{ items: T[] }>([key]);
}

function removeFromList<T extends { id: number }>(
  queryClient: QueryClient,
  key: string,
  ids: ReadonlySet<number>,
): void {
  queryClient.setQueryData<{ items: T[] }>([key], (old) =>
    old ? { items: old.items.filter((t) => !ids.has(t.id)) } : old,
  );
}

/** Roll back removed rows into the current list at their original
 * positions, without clobbering other rows' optimistic changes. */
function restoreToList<T extends { id: number }>(
  queryClient: QueryClient,
  key: string,
  previous: { items: T[] } | undefined,
  ids: ReadonlySet<number>,
): void {
  if (!previous) return;
  queryClient.setQueryData<{ items: T[] }>([key], (old) => {
    if (!old) return previous;
    const present = new Set(old.items.map((t) => t.id));
    const items = [...old.items];
    previous.items.forEach((tx, index) => {
      if (ids.has(tx.id) && !present.has(tx.id)) {
        items.splice(Math.min(index, items.length), 0, tx);
      }
    });
    return { items };
  });
}

function patchPendingRow(
  queryClient: QueryClient,
  id: number,
  patch: Partial<PendingTx>,
): void {
  queryClient.setQueryData<PendingData>(["pending"], (old) =>
    old
      ? {
          items: old.items.map((t) => (t.id === id ? { ...t, ...patch } : t)),
        }
      : old,
  );
}

/** Roll back only the fields an optimistic patch touched, from the
 * snapshot row, leaving any newer optimistic edits to other fields. */
function restorePendingPatch(
  queryClient: QueryClient,
  previous: PendingData | undefined,
  id: number,
  patch: Partial<PendingTx>,
): void {
  const before = previous?.items.find((t) => t.id === id);
  if (!before) return;
  const restored: Partial<PendingTx> = {};
  for (const key of Object.keys(patch) as (keyof PendingTx)[]) {
    Object.assign(restored, { [key]: before[key] });
  }
  patchPendingRow(queryClient, id, restored);
}

const SWIPE_THRESHOLD = 72;

/** Swipe actions for an inbox row: right = 放行入账 (accent, check),
 * left = 删除 (danger, trash). The action layer is revealed as the
 * row follows the finger and only fires past a clear threshold, so a
 * casual touch or a vertical scroll never triggers it. Gestures that
 * start on a select/input are left alone, and the click that ends a
 * swipe is swallowed so the row does not also expand/collapse. */
function Swipeable({
  children,
  onSwipeRight,
  onSwipeLeft,
  rightDisabled = false,
}: {
  children: ReactNode;
  onSwipeRight: () => void;
  onSwipeLeft: () => void;
  rightDisabled?: boolean;
}) {
  const [dx, setDx] = useState(0);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    pointerId: number;
    locked: boolean;
  } | null>(null);
  const suppressClickUntilRef = useRef(0);

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    if ((e.target as HTMLElement).closest("select, input, textarea")) return;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      pointerId: e.pointerId,
      locked: false,
    };
  }
  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const moveX = e.clientX - drag.startX;
    const moveY = e.clientY - drag.startY;
    if (!drag.locked) {
      if (Math.abs(moveX) < 10 && Math.abs(moveY) < 10) return;
      if (Math.abs(moveY) > Math.abs(moveX)) {
        dragRef.current = null;
        return;
      }
      drag.locked = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    const maxRight = rightDisabled ? 56 : 128;
    setDx(Math.max(-112, Math.min(maxRight, moveX)));
  }
  function endDrag(e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) {
    const drag = dragRef.current;
    dragRef.current = null;
    if (!drag || !drag.locked) {
      setDx(0);
      return;
    }
    const moveX = e.clientX - drag.startX;
    if (Math.abs(moveX) > 10) suppressClickUntilRef.current = Date.now() + 350;
    setDx(0);
    if (cancelled) return;
    if (moveX >= SWIPE_THRESHOLD && !rightDisabled) onSwipeRight();
    else if (moveX <= -SWIPE_THRESHOLD) onSwipeLeft();
  }

  const rightArmed = dx >= SWIPE_THRESHOLD && !rightDisabled;
  const leftArmed = dx <= -SWIPE_THRESHOLD;
  return (
    <div
      className="relative rounded-[20px]"
      style={{ touchAction: "pan-y" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endDrag(e, false)}
      onPointerCancel={(e) => endDrag(e, true)}
      onClickCapture={(e) => {
        if (Date.now() < suppressClickUntilRef.current) {
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      <div
        aria-hidden
        className="absolute inset-0 flex items-center justify-between overflow-hidden rounded-[20px] px-5"
        style={{
          background:
            dx > 0
              ? rightDisabled
                ? "var(--label-3)"
                : "var(--accent)"
              : "var(--danger)",
          opacity: dx === 0 ? 0 : 1,
        }}
      >
        <span
          className="flex items-center gap-1.5 text-body font-semibold text-[var(--on-accent)]"
          style={{
            opacity: dx > 0 ? Math.min(1, dx / SWIPE_THRESHOLD) : 0,
            transform: rightArmed ? "scale(1.12)" : "scale(1)",
            transition: "transform 120ms ease",
          }}
        >
          <Check size={20} strokeWidth={3} aria-hidden />
          {rightDisabled ? "明细对不平" : "放行入账"}
        </span>
        <span
          className="flex items-center gap-1.5 text-body font-semibold text-[var(--on-accent)]"
          style={{
            opacity: dx < 0 ? Math.min(1, -dx / SWIPE_THRESHOLD) : 0,
            transform: leftArmed ? "scale(1.12)" : "scale(1)",
            transition: "transform 120ms ease",
          }}
        >
          <Trash2 size={18} aria-hidden />
          删除
        </span>
      </div>
      <div
        className="relative"
        style={{
          transform: dx !== 0 ? `translateX(${dx}px)` : undefined,
          transition: dragRef.current?.locked ? "none" : "transform 180ms ease",
        }}
      >
        {children}
      </div>
    </div>
  );
}

function InboxCard({
  tx,
  onCollapse,
  onResolved,
  onActionError,
  onApproved,
  startEditing = false,
}: {
  tx: Tx;
  onCollapse: () => void;
  /** Called as this row leaves the inbox (approved or deleted,
   * optimistically) so the list can auto-expand the next one. */
  onResolved?: (id: number) => void;
  /** Approve/delete failures surface at list level: by the time the
   * server answers, this card has already left the list (optimistic
   * removal), so a card-local error would never be seen. */
  onActionError?: (message: string) => void;
  /** Fired as approval starts, for the undo toast. */
  onApproved?: (tx: Tx) => void;
  startEditing?: boolean;
}) {
  const queryClient = useQueryClient();
  const { subsFor, labelFor } = useTaxonomy();
  const [editing, setEditing] = useState(startEditing);
  useEffect(() => {
    if (startEditing) setEditing(true);
  }, [startEditing]);
  const [note, setNote] = useState(tx.note);
  const [error, setError] = useState<string | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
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

  // Category / subcategory / note edits are optimistic, mirroring the
  // server's side effects (a category change drops the old line items
  // and any riding proposal, and clears an incompatible subcategory),
  // so the pickers never snap back while the save is in flight.
  const update = useMutation({
    mutationKey: [...INBOX_ACTION_KEY],
    mutationFn: async (args: Parameters<typeof api.updateTransaction>[0]) =>
      await api.updateTransaction(args),
    onMutate: async (args) => {
      const previous = await snapshotList<PendingTx>(queryClient, "pending");
      const patch: Partial<PendingTx> = {};
      if (args.category !== undefined) {
        patch.category = args.category;
        if (args.category !== tx.category) {
          patch.subcategory = subsFor(args.category).includes(tx.subcategory)
            ? tx.subcategory
            : "";
          patch.lineItems = [];
          patch.proposedCategory = null;
          patch.proposedSubcategory = null;
          patch.suggestionConfidence = "";
          patch.suggestionNote = "";
        }
      }
      if (
        args.subcategory !== undefined &&
        (tx.lineItems.length === 0 || tx.category === "Dining")
      ) {
        // With line items the server derives the row subcategory from
        // the items and ignores a row-level pick, so patching it here
        // would bounce back on the settle refetch. Dining is the
        // exception: picking a meal unifies the whole receipt.
        patch.subcategory = args.subcategory;
        if (tx.category === "Dining" && tx.lineItems.length > 0) {
          patch.lineItems = tx.lineItems.map((i) => ({
            ...i,
            subcategory: args.subcategory ?? "",
          }));
        }
        if (args.subcategory !== tx.subcategory) {
          patch.proposedCategory = null;
          patch.proposedSubcategory = null;
          patch.suggestionConfidence = "";
          patch.suggestionNote = "";
        }
      }
      if (args.note !== undefined) patch.note = args.note;
      patchPendingRow(queryClient, tx.id, patch);
      return { previous, patch };
    },
    onError: (e, _args, context) => {
      if (context) {
        restorePendingPatch(queryClient, context.previous, tx.id, context.patch);
      }
      setError(
        e instanceof Error
          ? `${e.message}（已恢复原样）`
          : "保存失败，已恢复原样，请重试",
      );
    },
    onSettled: () => settleInbox(queryClient, invalidatePendingEdit),
  });
  // Per-line-item subcategory edits are optimistic: the regrouping
  // shows instantly, and a failed save rolls the card back with a
  // visible note instead of silently keeping the wrong grouping.
  const itemSub = useMutation({
    mutationKey: [...INBOX_ACTION_KEY],
    mutationFn: async (args: { lineItems: Tx["lineItems"] }) =>
      await api.updateTransaction({ id: tx.id, lineItems: args.lineItems }),
    onMutate: async (args) => {
      const previous = await snapshotList<PendingTx>(queryClient, "pending");
      patchPendingRow(queryClient, tx.id, { lineItems: args.lineItems });
      return { previous, patch: { lineItems: args.lineItems } };
    },
    onError: (_e, _args, context) => {
      if (context) {
        restorePendingPatch(queryClient, context.previous, tx.id, context.patch);
      }
      setError("改小类没保存，已恢复原样，请重试");
    },
    onSettled: () => settleInbox(queryClient, invalidatePendingEdit),
  });
  // Approve / delete remove the card immediately and expand the next
  // one; a failure puts the card back and reports at list level.
  const approve = useMutation({
    mutationKey: [...INBOX_ACTION_KEY],
    mutationFn: async () => await api.approveTransaction({ id: tx.id }),
    onMutate: async () => {
      const previous = await snapshotList<PendingTx>(queryClient, "pending");
      removeFromList(queryClient, "pending", new Set([tx.id]));
      onResolved?.(tx.id);
      onApproved?.(tx);
      return { previous };
    },
    onError: (e, _args, context) => {
      restoreToList(
        queryClient,
        "pending",
        context?.previous,
        new Set([tx.id]),
      );
      onActionError?.(
        e instanceof Error
          ? `放行失败：${e.message}（卡片已恢复）`
          : "放行失败，卡片已恢复，请重试",
      );
    },
    onSettled: () => settleInbox(queryClient, invalidateTx),
  });
  const reject = useMutation({
    mutationKey: [...INBOX_ACTION_KEY],
    mutationFn: async () => await api.rejectTransaction({ id: tx.id }),
    onMutate: async () => {
      const previous = await snapshotList<PendingTx>(queryClient, "pending");
      removeFromList(queryClient, "pending", new Set([tx.id]));
      onResolved?.(tx.id);
      return { previous };
    },
    onError: (e, _args, context) => {
      restoreToList(
        queryClient,
        "pending",
        context?.previous,
        new Set([tx.id]),
      );
      onActionError?.(
        e instanceof Error
          ? `删除失败：${e.message}（卡片已恢复）`
          : "删除失败，卡片已恢复，请重试",
      );
    },
    onSettled: () => settleInbox(queryClient, invalidateTx),
  });

  const groups = useMemo(() => itemGroups(tx), [tx]);
  const itemsSum = tx.lineItems.reduce((s, i) => s + i.amountCents, 0);
  const mismatch = tx.lineItems.length > 0 && itemsSum !== tx.amountCents;

  function changeItemSubcategory(index: number, subcategory: string) {
    const lineItems = tx.lineItems.map((item, i) =>
      i === index ? { ...item, subcategory } : item,
    );
    setError(null);
    itemSub.mutate({ lineItems });
  }

  const subOptions = [
    ...subsFor(tx.category),
    TAX_SUBCATEGORY,
  ];

  return (
    <article className="card p-4" aria-label={`待核实 ${tx.merchant || tx.category}`}>
      <div className="flex items-start gap-3">
        <button
          type="button"
          onClick={onCollapse}
          aria-label={`收起 ${tx.merchant || tx.category}`}
          className="flex min-h-11 min-w-0 flex-1 items-start gap-3 text-left"
        >
          <CategoryIcon category={tx.category} size={40} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-body font-semibold text-[var(--label)]">
              {tx.merchant || labelFor(tx.category)}
            </span>
            <span className="mt-0.5 block truncate text-callout text-[var(--label-2)]">
              {dateLine(tx)}
            </span>
            {tx.note && (
              <span className="mt-0.5 block truncate text-footnote text-[var(--label-2)]">
                {tx.note}
              </span>
            )}
          </span>
          <Money
            cents={tx.amountCents}
            tier="title"
            tone={tx.type === "income" ? "income" : "expense"}
          />
        </button>
        <div className="relative shrink-0" ref={menuRef}>
          <button
            type="button"
            aria-label={`更多操作 ${tx.merchant || tx.id}`}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            onClick={() => setMenuOpen((v) => !v)}
            className="press-scale flex h-11 w-11 items-center justify-center rounded-full text-[var(--label-2)]"
          >
            <Ellipsis size={22} aria-hidden />
          </button>
          {menuOpen && (
            <div
              role="menu"
              aria-label="卡片操作"
              className="glass absolute right-0 top-full z-30 mt-1 w-44 overflow-hidden rounded-[var(--r-card)] p-1.5"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setEditing(true);
                }}
                className="press-row min-h-11 w-full rounded-2xl px-3.5 py-2.5 text-left text-callout text-[var(--label)]"
              >
                改分类
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setConfirmingDelete(true);
                }}
                className="press-row min-h-11 w-full rounded-2xl px-3.5 py-2.5 text-left text-callout"
                style={{ color: "var(--danger-text)" }}
              >
                删除
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <CategoryChipSelect
          tx={tx}
          ariaLabel={`大类 ${tx.merchant || tx.id}`}
          onChange={(category) => {
            setError(null);
            update.mutate({ id: tx.id, category });
          }}
        />
        <SubcategoryPicker
          tx={tx}
          onChange={(subcategory) => {
            setError(null);
            update.mutate({ id: tx.id, subcategory });
          }}
        />
        {tx.proposedCategory && (
          <span
            className="inline-flex items-center rounded-full px-3 py-1.5 text-callout font-medium"
            style={{ background: "var(--accent)", color: "var(--on-accent)" }}
            title="放行入账时会一并新建这个大类；改分类或删除这笔则不建"
          >
            新大类：{categoryLabel(tx.proposedCategory)}
            {tx.proposedSubcategory ? ` · ${tx.proposedSubcategory}` : ""}
          </span>
        )}
        {!tx.proposedCategory && tx.proposedSubcategory && (
          <span
            className="inline-flex items-center rounded-full px-3 py-1.5 text-callout font-medium"
            style={{ background: "var(--accent)", color: "var(--on-accent)" }}
            title="放行入账时会一并新建这个小类；改分类或删除这笔则不建"
          >
            新小类：{tx.proposedSubcategory}
          </span>
        )}
        {tx.suggestionConfidence === "low" && (
          <span
            className="inline-flex items-center rounded-full px-3 py-1.5 text-callout font-medium"
            style={{ background: "var(--status-pending-bg)", color: "var(--status-pending-text)" }}
          >
            待确认
          </span>
        )}
      </div>

      {tx.suggestionNote && (
        <p className="mt-2 text-footnote leading-snug text-[var(--label-2)]">
          {cleanSuggestionNote(tx.suggestionNote)}
          {tx.proposedCategory || tx.proposedSubcategory
            ? "。点「放行入账」= 一并批准新分类；改分类或删除 = 不建。"
            : ""}
        </p>
      )}


      {groups.length > 0 && (
        <div className="mt-2">
          {groups.map((group) => (
            <div
              key={group.subcategory}
              className="border-b border-[var(--separator)] py-2 last:border-b-0"
            >
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-callout font-medium text-[var(--label-2)]">
                  {group.subcategory}
                </p>
                <p className="tnum text-callout text-[var(--label-2)]">
                  <Money cents={group.subtotal} />
                </p>
              </div>
              <ul className="mt-1">
                {group.items.map((item) => {
                  const index = tx.lineItems.indexOf(item);
                  const meta = lineItemMeta(item);
                  return (
                    <li
                      key={index}
                      className="flex items-center justify-between gap-3 py-1 pl-3"
                    >
                      <span className="min-w-0 text-callout text-[var(--label)]">
                        {item.name}
                        {meta && (
                          <span className="ml-1 text-callout text-[var(--label-2)]">
                            {meta}
                          </span>
                        )}
                      </span>
                      {editing && tx.category !== "Dining" ? (
                        <span className="flex shrink-0 items-center gap-2">
                          <select
                            aria-label={`明细小类 ${item.name}`}
                            value={item.subcategory}
                            onChange={(e) =>
                              changeItemSubcategory(index, e.target.value)
                            }
                            className="min-h-11 rounded-lg border border-[var(--separator)] bg-[var(--surface)] px-1.5 py-1 text-callout text-[var(--label)]"
                          >
                            <option value="">待细分</option>
                            {(item.subcategory !== "" &&
                            !subOptions.includes(item.subcategory)
                              ? [item.subcategory, ...subOptions]
                              : subOptions
                            ).map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                          <span className="tnum text-callout text-[var(--label)]">
                            <Money cents={item.amountCents} />
                          </span>
                        </span>
                      ) : (
                        <span className="tnum shrink-0 text-callout text-[var(--label)]">
                          <Money cents={item.amountCents} />
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <input
          aria-label={`备注 ${tx.merchant || tx.id}`}
          value={note}
          placeholder="备注"
          {...FIELDS.updateTransaction.note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={() => {
            if (note !== tx.note) update.mutate({ id: tx.id, note });
          }}
          className="mt-3 min-h-11 w-full rounded-[var(--r-inset)] border border-[var(--separator)] bg-[var(--surface)] px-3 py-2 text-callout text-[var(--label)]"
        />
      )}

      {mismatch && (
        <p role="alert" className="mt-3 text-callout" style={{ color: "var(--danger-text)" }}>
          明细合计 <Money cents={itemsSum} tone="negative" />，与总额差{" "}
          <Money cents={Math.abs(itemsSum - tx.amountCents)} tone="negative" />
          ，对平后才能放行
        </p>
      )}
      <ErrorNote message={error} />

      <div className="mt-4 flex items-center gap-2">
        <button
          type="button"
          aria-expanded={editing}
          onClick={() => setEditing((v) => !v)}
          className="press-scale h-[50px] flex-1 rounded-full text-body font-medium text-[var(--label)]"
          style={{ background: "var(--surface-2)" }}
        >
          改分类
        </button>
        <button
          type="button"
          disabled={mismatch || approve.isPending}
          onClick={() => approve.mutate()}
          className="press-scale h-[50px] flex-[2] rounded-full bg-[var(--accent)] text-body font-semibold text-[var(--on-accent)] disabled:opacity-40"
        >
          放行入账
        </button>
      </div>
      {confirmingDelete && (
        <div className="mt-2 flex items-center gap-2">
          <button
            type="button"
            disabled={reject.isPending}
            onClick={() => reject.mutate()}
            className="press-scale min-h-11 flex-1 rounded-full px-4 py-2 text-callout font-semibold text-[var(--on-accent)] disabled:opacity-50"
            style={{ background: "var(--danger)" }}
          >
            确认删除
          </button>
          <button
            type="button"
            onClick={() => setConfirmingDelete(false)}
            className="press-scale min-h-11 rounded-full px-4 py-2 text-callout font-medium text-[var(--label)]"
            style={{ background: "var(--surface-2)" }}
          >
            取消
          </button>
        </div>
      )}
    </article>
  );
}

function CollapsedRow({
  tx,
  onExpand,
}: {
  tx: Tx;
  onExpand: () => void;
}) {
  const { labelFor } = useTaxonomy();
  // A receipt split across several subcategories shows the category
  // alone here; the split itself is in the expanded card's groups.
  const itemSubCount = new Set(
    tx.lineItems.map((i) => i.subcategory).filter((s) => s !== ""),
  ).size;
  const detail =
    itemSubCount >= 2 ? "" : splitLabel(tx) || "待细分";
  const [, m = "", d = ""] = tx.date.split("-");
  // When the entry carries a proposal or a low-confidence flag, that
  // marker matters more than the generic 待细分 detail — show it in
  // its place so the collapsed line never truncates it away.
  const marker = tx.proposedCategory
    ? `新大类：${categoryLabel(tx.proposedCategory)}`
    : tx.proposedSubcategory
      ? `新小类：${tx.proposedSubcategory}`
      : tx.suggestionConfidence === "low"
        ? "待确认"
        : null;
  const detailText =
    marker && (detail === "待细分" || detail === "")
      ? marker
      : detail;
  const showMarkerTail = marker !== null && detailText !== marker;
  return (
    <button
      type="button"
      onClick={onExpand}
      aria-label={`展开待核实 ${tx.merchant || tx.category}`}
      className="press-row flex min-h-11 w-full items-center gap-3 px-4 py-3 text-left"
    >
      <CategoryIcon category={tx.category} size={40} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-medium text-[var(--label)]">
          {tx.merchant || labelFor(tx.category)}
        </span>
        <span className="mt-0.5 block truncate text-footnote text-[var(--label-2)]">
          {Number.parseInt(m, 10)}/{Number.parseInt(d, 10)} ·{" "}
          {labelFor(tx.category)}
          {detailText && <> · {detailText}</>}
          {showMarkerTail && (
            <span
              style={{
                color: tx.suggestionConfidence === "low" && !tx.proposedCategory && !tx.proposedSubcategory
                  ? "var(--status-pending-text)"
                  : "var(--accent)",
              }}
            >
              {" "}· {marker}
            </span>
          )}
        </span>
        {tx.note && (
          <span className="mt-0.5 block truncate text-footnote text-[var(--label-2)]">
            {tx.note}
          </span>
        )}
      </span>
      <Money cents={tx.amountCents} tier="row" tone={tx.type === "income" ? "income" : "expense"} />
    </button>
  );
}

/** A purchase + full-refund offset pair, folded and greyed as
 * 「已全额退款 · 净额 $0」. Expanding reveals both original pending
 * cards, each still individually approvable/deletable. */
function RefundPairCard({
  pair,
  expanded,
  onToggle,
  onResolved,
  onActionError,
  onApproved,
}: {
  pair: RefundPair<Tx>;
  expanded: boolean;
  onToggle: () => void;
  onResolved?: (ids: number[]) => void;
  onActionError?: (message: string) => void;
  onApproved?: (txs: Tx[]) => void;
}) {
  const queryClient = useQueryClient();
  const { labelFor } = useTaxonomy();
  const [error, setError] = useState<string | null>(null);
  const approveBoth = useMutation({
    mutationKey: [...INBOX_ACTION_KEY],
    mutationFn: async () => {
      await api.approveTransaction({ id: pair.positive.id });
      await api.approveTransaction({ id: pair.negative.id });
    },
    onMutate: async () => {
      const ids = new Set([pair.positive.id, pair.negative.id]);
      const previous = await snapshotList<PendingTx>(queryClient, "pending");
      removeFromList(queryClient, "pending", ids);
      onResolved?.([...ids]);
      onApproved?.([pair.positive, pair.negative]);
      return { previous, ids };
    },
    onError: (e, _args, context) => {
      if (context) {
        restoreToList(queryClient, "pending", context.previous, context.ids);
      }
      const message =
        e instanceof Error
          ? `放行失败：${e.message}（卡片已恢复）`
          : "放行失败，卡片已恢复，请重试";
      if (onActionError) onActionError(message);
      else setError(message);
    },
    onSettled: () => settleInbox(queryClient, invalidateTx),
  });
  const title =
    pair.positive.note.split("·")[0]?.trim() ||
    pair.positive.merchant ||
    labelFor(pair.positive.category);
  const shortDate = (date: string) => {
    const [, m = "", d = ""] = date.split("-");
    return `${Number.parseInt(m, 10)}/${Number.parseInt(d, 10)}`;
  };
  return (
    <div className="space-y-3">
      <article
        className="card p-4"
        style={{ opacity: 0.72 }}
        aria-label={`已全额退款 ${title}`}
      >
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-label={`${expanded ? "收起" : "展开"}已全额退款 ${title}`}
          className="flex min-h-11 w-full items-start gap-3 text-left"
        >
          <CategoryIcon category={pair.positive.category} size={40} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-body font-semibold text-[var(--label-2)]">
              {title}
            </span>
            <span className="mt-0.5 block truncate text-callout text-[var(--label-2)]">
              {pair.positive.merchant} · {labelFor(pair.positive.category)}
              {pair.positive.subcategory
                ? ` · ${pair.positive.subcategory}`
                : ""}
            </span>
            <span className="tnum mt-0.5 block truncate text-footnote text-[var(--label-2)]">
              {shortDate(pair.positive.date)} 支出{" "}
              <Money cents={pair.positive.amountCents} /> ·{" "}
              {shortDate(pair.negative.date)} 退款{" "}
              <Money cents={pair.negative.amountCents} />
            </span>
          </span>
          <span className="shrink-0 text-right">
            <span
              className="inline-block rounded-full px-2.5 py-1 text-caption font-semibold"
              style={{
                background: "var(--surface-2)",
                color: "var(--label-2)",
              }}
            >
              已全额退款 · 净额 $0
            </span>
            <span aria-hidden className="mt-1 flex justify-end text-[var(--label-2)]">
              {expanded ? (
                <ChevronDown size={16} aria-hidden />
              ) : (
                <ChevronRight size={16} aria-hidden />
              )}
            </span>
          </span>
        </button>
        {expanded && (
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              disabled={approveBoth.isPending}
              onClick={() => approveBoth.mutate()}
              className="press-scale h-[50px] flex-1 rounded-full bg-[var(--accent)] px-5 py-2.5 text-body font-semibold text-[var(--on-accent)] disabled:opacity-50"
            >
              放行两笔
            </button>
            <span className="text-footnote text-[var(--label-2)]">
              退款记负支出，不记收入
            </span>
          </div>
        )}
        <ErrorNote message={error} />
      </article>
      {expanded && (
        <>
          <InboxCard
            tx={pair.positive}
            onCollapse={onToggle}
            onResolved={(id) => onResolved?.([id])}
            onActionError={onActionError}
            onApproved={(tx) => onApproved?.([tx])}
          />
          <InboxCard
            tx={pair.negative}
            onCollapse={onToggle}
            onResolved={(id) => onResolved?.([id])}
            onActionError={onActionError}
            onApproved={(tx) => onApproved?.([tx])}
          />
        </>
      )}
    </div>
  );
}

const PROPOSAL_KIND_LABELS: Record<string, string> = {
  new_category: "新建大类",
  new_subcategory: "新建小类",
  merge: "合并小类",
  reclassify: "建议改分",
};

/** 分类整理：housekeeping proposals (new categories from recurring
 * Uncategorized themes, near-duplicate subcategory merges, historical
 * entries that now classify confidently). Each applies only when the
 * user taps 批准 — nothing here ever changes the ledger by itself.
 * Proposals attached to a pending transaction ride on that
 * transaction's card instead and are not repeated here. */
function TidyProposals({ pendingIds }: { pendingIds: Set<number> }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const proposals = useQuery({
    queryKey: ["categoryProposals"],
    queryFn: () => api.listCategoryProposals({}),
  });
  const approve = useMutation({
    mutationFn: async (id: number) => await api.approveCategoryProposal({ id }),
    onSuccess: () => invalidateTaxonomy(queryClient),
    onError: (e) => setError(e instanceof Error ? e.message : "批准失败"),
  });
  const reject = useMutation({
    mutationFn: async (id: number) => await api.rejectCategoryProposal({ id }),
    onSuccess: () => invalidateProposals(queryClient),
    onError: (e) => setError(e instanceof Error ? e.message : "拒绝失败"),
  });

  const items = (proposals.data?.proposals ?? []).filter(
    (p) => p.txId === null || !pendingIds.has(p.txId),
  );
  if (proposals.isPending || items.length === 0) return null;

  return (
    <section aria-label="分类整理" className="mt-6">
      <h2 className="px-1 text-title-2 font-bold text-[var(--label)]">分类整理</h2>
      <p className="mt-1 px-1 text-footnote text-[var(--label-2)]">
        它定期整理出来的建议，逐条批准或拒绝就行；不批准不会动你的账。
      </p>
      <div className="card mt-3 overflow-hidden">
        <ul className="ios-list ios-list-plain">
          {items.map((p) => (
            <li key={p.id} className="press-row px-4 py-3">
              <div className="flex items-start gap-3">
                <span
                  className="mt-0.5 shrink-0 rounded-full px-2.5 py-1 text-caption font-semibold"
                  style={{
                    background: "var(--accent-soft)",
                    color: "var(--accent)",
                  }}
                >
                  {PROPOSAL_KIND_LABELS[p.kind] ?? p.kind}
                </span>
                <p className="min-w-0 flex-1 text-callout leading-snug text-[var(--label)]">
                  {p.reason}
                </p>
              </div>
              <div className="mt-2.5 flex gap-2 pl-1">
                <button
                  type="button"
                  disabled={approve.isPending || reject.isPending}
                  onClick={() => approve.mutate(p.id)}
                  aria-label={`批准建议：${p.reason}`}
                  className="press-scale min-h-11 rounded-full bg-[var(--accent)] px-4 py-1.5 text-callout font-semibold text-[var(--on-accent)] disabled:opacity-50"
                >
                  批准
                </button>
                <button
                  type="button"
                  disabled={approve.isPending || reject.isPending}
                  onClick={() => reject.mutate(p.id)}
                  aria-label={`拒绝建议：${p.reason}`}
                  className="press-scale min-h-11 rounded-full px-4 py-1.5 text-callout text-[var(--label)] disabled:opacity-50"
                  style={{ background: "var(--surface-2)" }}
                >
                  拒绝
                </button>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <ErrorNote message={error} />
    </section>
  );
}

export function InboxTab() {
  const queryClient = useQueryClient();
  const { labelFor } = useTaxonomy();
  const [segment, setSegment] = useState<"pending" | "posted">("pending");
  // undefined = not chosen yet (auto-expand the first row); null = the
  // user collapsed everything on purpose and it stays collapsed.
  const [expandedId, setExpandedId] = useState<number | null | undefined>(
    undefined,
  );
  const [editingIntentId, setEditingIntentId] = useState<number | null>(null);
  const [expandedPairKey, setExpandedPairKey] = useState<string | null>(null);
  // The batch fixed when the confirmation sheet opens: exactly these
  // {id, version} pairs are approved, nothing that arrives later.
  const [confirmingAll, setConfirmingAll] = useState<
    { id: number; version: string }[] | null
  >(null);
  const [allResult, setAllResult] = useState<string | null>(null);
  // Undo toast (§6.2): the just-approved rows, held for 5 seconds.
  const [toast, setToast] = useState<Tx[] | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  function showToast(txs: Tx[]) {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast(txs);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 5000);
  }
  useEffect(
    () => () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    },
    [],
  );

  const pending = useQuery({
    queryKey: ["pending"],
    queryFn: () => api.listPending({}),
  });
  const posted = useQuery({
    queryKey: ["recentConfirmed"],
    queryFn: () => api.listRecentConfirmed({ limit: 50 }),
    enabled: segment === "posted",
  });
  // Undo: the row leaves 已放行 immediately and reappears in 待核实
  // (newest-first, approximated by id until the settle refetch);
  // a failure puts it back in 已放行 and takes it out of 待核实.
  const unapprove = useMutation({
    mutationKey: [...INBOX_ACTION_KEY],
    mutationFn: async (id: number) => await api.unapproveTransaction({ id }),
    onMutate: async (id) => {
      setAllResult(null);
      const previousPosted = await snapshotList<PendingTx>(
        queryClient,
        "recentConfirmed",
      );
      const row = previousPosted?.items.find((t) => t.id === id);
      removeFromList(queryClient, "recentConfirmed", new Set([id]));
      if (row) {
        queryClient.setQueryData<PendingData>(["pending"], (old) => {
          if (!old || old.items.some((t) => t.id === id)) return old;
          const items = [...old.items];
          const at = items.findIndex((t) => t.id < id);
          items.splice(at === -1 ? items.length : at, 0, row);
          return { items };
        });
      }
      return { previousPosted };
    },
    onError: (e, id, context) => {
      restoreToList(
        queryClient,
        "recentConfirmed",
        context?.previousPosted,
        new Set([id]),
      );
      removeFromList(queryClient, "pending", new Set([id]));
      setAllResult(
        e instanceof Error
          ? `撤回失败：${e.message}（已恢复）`
          : "撤回失败，已恢复，请重试",
      );
    },
    onSettled: () => settleInbox(queryClient, invalidateTx),
  });
  // Toast undo: approved rows return to 待核实 at once (approximate
  // position by id until the settle refetch restores exact order).
  const undoApprove = useMutation({
    mutationKey: [...INBOX_ACTION_KEY],
    mutationFn: async (txs: Tx[]) => {
      for (const tx of txs) await api.unapproveTransaction({ id: tx.id });
    },
    onMutate: async (txs) => {
      setToast(null);
      const previous = await snapshotList<PendingTx>(queryClient, "pending");
      queryClient.setQueryData<PendingData>(["pending"], (old) => {
        if (!old) return old;
        const present = new Set(old.items.map((t) => t.id));
        const items = [...old.items];
        for (const tx of txs) {
          if (present.has(tx.id)) continue;
          const at = items.findIndex((t) => t.id < tx.id);
          items.splice(at === -1 ? items.length : at, 0, tx as PendingTx);
        }
        return { items };
      });
      if (txs[0]) setExpandedId(txs[0].id);
      return { previous, ids: new Set(txs.map((t) => t.id)) };
    },
    onError: (e, _txs, context) => {
      if (context) {
        removeFromList(queryClient, "pending", context.ids);
      }
      setAllResult(
        e instanceof Error
          ? `撤销失败：${e.message}（已恢复）`
          : "撤销失败，已恢复，请重试",
      );
    },
    onSettled: () => settleInbox(queryClient, invalidateTx),
  });
  // Swipe-right approve: card leaves and the next expands at once.
  const swipeApprove = useMutation({
    mutationKey: [...INBOX_ACTION_KEY],
    mutationFn: async (ids: number[]) => {
      for (const id of ids) await api.approveTransaction({ id });
      return ids;
    },
    onMutate: async (ids) => {
      setAllResult(null);
      const previous = await snapshotList<PendingTx>(queryClient, "pending");
      const txs = (previous?.items ?? []).filter((t) => ids.includes(t.id));
      removeFromList(queryClient, "pending", new Set(ids));
      handleResolved(ids);
      if (txs.length > 0) showToast(txs as Tx[]);
      return { previous, ids };
    },
    onError: (e, _ids, context) => {
      if (context) {
        restoreToList(
          queryClient,
          "pending",
          context.previous,
          new Set(context.ids),
        );
      }
      setAllResult(
        e instanceof Error
          ? `放行失败：${e.message}（卡片已恢复）`
          : "放行失败，卡片已恢复，请重试",
      );
    },
    onSettled: () => settleInbox(queryClient, invalidateTx),
  });
  // Swipe-left delete: card leaves at once; failure restores it.
  const swipeDelete = useMutation({
    mutationKey: [...INBOX_ACTION_KEY],
    mutationFn: async (id: number) => await api.rejectTransaction({ id }),
    onMutate: async (id) => {
      setAllResult(null);
      const previous = await snapshotList<PendingTx>(queryClient, "pending");
      removeFromList(queryClient, "pending", new Set([id]));
      handleResolved([id]);
      return { previous, id };
    },
    onError: (e, _id, context) => {
      if (context) {
        restoreToList(
          queryClient,
          "pending",
          context.previous,
          new Set([context.id]),
        );
      }
      setAllResult(
        e instanceof Error
          ? `删除失败：${e.message}（卡片已恢复）`
          : "删除失败，卡片已恢复，请重试",
      );
    },
    onSettled: () => settleInbox(queryClient, invalidateTx),
  });
  // Approve-all (§6.2): eligible cards leave at once; mismatched and
  // proposal rows stay (the server skips them too). A failure
  // restores the removed cards.
  const approveAll = useMutation({
    mutationKey: [...INBOX_ACTION_KEY],
    mutationFn: async (batch: { id: number; version: string }[]) =>
      await api.approveAllTransactions({ items: batch }),
    onMutate: async (batch) => {
      setAllResult(null);
      const previous = await snapshotList<PendingTx>(queryClient, "pending");
      const ids = new Set(batch.map((b) => b.id));
      removeFromList(queryClient, "pending", ids);
      setExpandedId(null);
      setExpandedPairKey(null);
      setConfirmingAll(null);
      return { previous, ids };
    },
    onSuccess: (r) => {
      setAllResult(
        r.skipped.length > 0
          ? `已放行 ${r.approved} 笔；${r.skipped.length} 笔需要你看，留在列表里：${r.skipped.map((s) => s.merchant || `#${s.id}`).join("、")}`
          : `已放行全部 ${r.approved} 笔`,
      );
    },
    onError: (e, _args, context) => {
      if (context) {
        restoreToList(queryClient, "pending", context.previous, context.ids);
      }
      setAllResult(
        e instanceof Error
          ? `全部放行失败：${e.message}（卡片已恢复）`
          : "全部放行失败，卡片已恢复，请重试",
      );
    },
    onSettled: () => settleInbox(queryClient, invalidateTx),
  });

  const items = pending.data?.items ?? [];
  const { pairs, pairedIds } = useMemo(
    () => findRefundPairs(items),
    [items],
  );
  const postedItems = posted.data?.items ?? [];
  const { pairedIds: postedPairedIds } = useMemo(
    () => findRefundPairs(postedItems),
    [postedItems],
  );
  // First open expands the first unpaired row; if the expanded row
  // leaves the inbox some other way, fall forward to the next one
  // instead of leaving everything collapsed. A deliberate collapse
  // (expandedId === null) is respected.
  const prevPendingCountRef = useRef(0);
  useEffect(() => {
    if (!pending.data) return;
    const prevCount = prevPendingCountRef.current;
    prevPendingCountRef.current = items.length;
    if (expandedId === undefined) {
      setExpandedId(items.find((t) => !pairedIds.has(t.id))?.id ?? null);
    } else if (
      expandedId !== null &&
      !items.some((t) => t.id === expandedId)
    ) {
      setExpandedId(items.find((t) => !pairedIds.has(t.id))?.id ?? null);
    } else if (
      expandedId === null &&
      prevCount === 0 &&
      items.length > 0
    ) {
      // The inbox was empty (nothing to expand) and rows just
      // arrived — open the first one. A collapse made while rows
      // were present has prevCount > 0 and stays collapsed.
      setExpandedId(items.find((t) => !pairedIds.has(t.id))?.id ?? null);
    }
  }, [pending.data, items, expandedId, pairedIds]);

  /** After approving/deleting, expand the next row in list order (the
   * surviving half of a refund pair first), so consecutive approvals
   * never need a tap to open the next card. */
  function handleResolved(removedIds: number[]) {
    setAllResult(null);
    const removed = new Set(removedIds);
    const partner = items.find(
      (t) =>
        !removed.has(t.id) &&
        pairs.some(
          (pair) =>
            (pair.positive.id === t.id && removed.has(pair.negative.id)) ||
            (pair.negative.id === t.id && removed.has(pair.positive.id)),
        ),
    );
    let next: number | null = partner?.id ?? null;
    if (next === null) {
      const from = items.findIndex((t) => removed.has(t.id));
      const candidate = (t: Tx) => !removed.has(t.id) && !pairedIds.has(t.id);
      for (let i = from + 1; i < items.length && next === null; i++) {
        const t = items[i];
        if (t && candidate(t)) next = t.id;
      }
      for (let i = from - 1; i >= 0 && next === null; i--) {
        const t = items[i];
        if (t && candidate(t)) next = t.id;
      }
    }
    setExpandedPairKey(null);
    setEditingIntentId(null);
    setExpandedId(next);
  }

  const eligibleCount = items.filter((t) => !needsReview(t)).length;
  const reviewCount = items.length - eligibleCount;

  return (
    <div>
      <h1 className="text-title-l font-bold text-[var(--label)]">收件箱</h1>
      <div className="mt-4">
        <Segmented
          label="收件箱分段"
          value={segment}
          onChange={setSegment}
          options={[
            { value: "pending", label: `待核实 ${items.length}` },
            { value: "posted", label: "已放行" },
          ]}
        />
      </div>

      {allResult && (
        <p role="status" className="mt-3 text-callout text-[var(--label-2)]">
          {allResult}
        </p>
      )}

      {segment === "pending" ? (
        <div className="mt-4 space-y-3">
          {pending.isPending && (
            <>
              <div className="skeleton h-64 w-full" />
              <div className="skeleton h-20 w-full" />
            </>
          )}
          {pending.error && (
            <p role="alert" className="text-callout" style={{ color: "var(--danger-text)" }}>
              收件箱加载失败，下拉或切换页面重试。
            </p>
          )}
          {pending.data && items.length === 0 && (
            <div className="card px-4 py-12 text-center">
              <p className="flex items-center justify-center gap-2 text-callout text-[var(--label-2)]">
                <Check size={18} aria-hidden />
                全部核实完毕
              </p>
            </div>
          )}
          {(() => {
            const renderedPairKeys = new Set<string>();
            return items.map((tx) => {
              const pair = pairs.find(
                (p) => p.positive.id === tx.id || p.negative.id === tx.id,
              );
              if (pair) {
                if (renderedPairKeys.has(pair.key)) return null;
                renderedPairKeys.add(pair.key);
                return (
                  <Swipeable
                    key={pair.key}
                    onSwipeRight={() =>
                      swipeApprove.mutate([pair.positive.id, pair.negative.id])
                    }
                    onSwipeLeft={() => setExpandedPairKey(pair.key)}
                  >
                    <RefundPairCard
                      pair={pair}
                      expanded={expandedPairKey === pair.key}
                      onToggle={() =>
                        setExpandedPairKey((cur) =>
                          cur === pair.key ? null : pair.key,
                        )
                      }
                      onResolved={handleResolved}
                      onActionError={setAllResult}
                      onApproved={showToast}
                    />
                  </Swipeable>
                );
              }
              const swipeLeft = () => swipeDelete.mutate(tx.id);
              return (
                <Swipeable
                  key={tx.id}
                  rightDisabled={hasMismatch(tx)}
                  onSwipeRight={() => swipeApprove.mutate([tx.id])}
                  onSwipeLeft={swipeLeft}
                >
                  {tx.id === expandedId ? (
                    <InboxCard
                      tx={tx}
                      startEditing={editingIntentId === tx.id}
                      onCollapse={() => {
                        setExpandedId(null);
                        setEditingIntentId(null);
                      }}
                      onResolved={(id) => handleResolved([id])}
                      onActionError={setAllResult}
                      onApproved={(approved) => showToast([approved])}
                    />
                  ) : (
                    <div className="card overflow-hidden">
                      <CollapsedRow
                        tx={tx}
                        onExpand={() => {
                          setExpandedId(tx.id);
                          setEditingIntentId(null);
                        }}
                      />
                    </div>
                  )}
                </Swipeable>
              );
            });
          })()}
          <TidyProposals pendingIds={new Set(items.map((t) => t.id))} />
          {eligibleCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setAllResult(null);
                setConfirmingAll(
                  items
                    .filter((t) => !needsReview(t))
                    .map((t) => ({ id: t.id, version: t.version })),
                );
              }}
              className="press-scale mx-auto flex min-h-11 items-center px-4 py-2 text-body font-semibold text-[var(--accent)]"
            >
              {reviewCount > 0
                ? `放行其余 ${eligibleCount} 笔（${reviewCount} 笔需要你看）`
                : `全部放行 ${eligibleCount} 笔`}
            </button>
          )}
        </div>
      ) : (
        <div className="mt-4">
          {posted.isPending && <div className="skeleton h-40 w-full" />}
          {posted.data && posted.data.items.length === 0 && (
            <p className="mt-4 text-callout text-[var(--label-2)]">
              还没有已放行的记录。
            </p>
          )}
          {posted.data && posted.data.items.length > 0 && (
            <div className="card overflow-hidden">
              <ul className="ios-list ios-list-sm">
                {posted.data.items.map((tx) => (
                  <li
                    key={tx.id}
                    className="flex items-center gap-3 px-4 py-3"
                    style={
                      postedPairedIds.has(tx.id) ? { opacity: 0.62 } : undefined
                    }
                  >
                    <CategoryIcon category={tx.category} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-body font-medium text-[var(--label)]">
                        {tx.merchant || labelFor(tx.category)}
                        {postedPairedIds.has(tx.id) && (
                          <span className="ml-2 text-caption font-medium text-[var(--label-2)]">
                            已全额退款 · 净额 $0
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block truncate text-footnote text-[var(--label-2)]">
                        {tx.date.slice(5)} · {labelFor(tx.category)}
                        {tx.subcategory ? ` · ${tx.subcategory}` : ""}
                      </span>
                      {tx.note && (
                        <span className="mt-0.5 block truncate text-footnote text-[var(--label-2)]">
                          {tx.note}
                        </span>
                      )}
                    </span>
                    <Money cents={tx.amountCents} tier="row" tone={tx.type === "income" ? "income" : "expense"} />
                    <button
                      type="button"
                      aria-label={`撤回放行 ${tx.merchant || tx.id}`}
                      onClick={() => unapprove.mutate(tx.id)}
                      className="press-scale min-h-11 shrink-0 rounded-full px-3 py-1.5 text-callout text-[var(--label-2)]"
                      style={{ background: "var(--surface-2)" }}
                    >
                      撤回
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="mt-2 px-1 text-footnote text-[var(--label-2)]">
            撤回后这笔回到待核实，不再计入统计。
          </p>
        </div>
      )}

      {confirmingAll && (
        <BottomSheet label="全部放行确认" onClose={() => setConfirmingAll(null)}>
          <div className="px-4 pb-4">
            <p className="text-center text-body font-semibold text-[var(--label)]">
              放行 {confirmingAll.length} 笔？
            </p>
            {reviewCount > 0 && (
              <p className="mt-1 text-center text-callout text-[var(--label-2)]">
                {reviewCount} 笔需要你看，会留在列表里
              </p>
            )}
            <button
              type="button"
              disabled={approveAll.isPending}
              onClick={() => approveAll.mutate(confirmingAll)}
              className="press-scale mt-4 min-h-11 w-full rounded-full bg-[var(--accent)] px-5 py-3 text-body font-semibold text-[var(--on-accent)] disabled:opacity-50"
            >
              放行 {confirmingAll.length} 笔
            </button>
            <button
              type="button"
              onClick={() => setConfirmingAll(null)}
              className="press-scale mt-2 min-h-11 w-full rounded-full px-5 py-3 text-body font-medium text-[var(--label)]"
              style={{ background: "var(--surface-2)" }}
            >
              取消
            </button>
          </div>
        </BottomSheet>
      )}

      {toast && toast.length > 0 && (
        <div
          role="status"
          className="toast-enter fixed inset-x-0 z-30 px-4"
          style={{
            bottom:
              "calc(76px + var(--twsa-safe-area-inset-bottom, 0px))",
          }}
        >
          <div className="glass mx-auto flex w-full max-w-xl items-center gap-3 rounded-full py-2 pl-5 pr-2">
            <span className="min-w-0 flex-1 truncate text-callout text-[var(--label)]">
              已放行{" "}
              {toast.length === 1
                ? `${toast[0]?.merchant || labelFor(toast[0]?.category ?? "")} `
                : `${toast.length} 笔 `}
              <Money
                cents={toast.reduce((sum, t) => sum + t.amountCents, 0)}
              />
            </span>
            <button
              type="button"
              onClick={() => undoApprove.mutate(toast)}
              className="press-scale min-h-11 shrink-0 rounded-full px-4 py-2 text-callout font-semibold text-[var(--accent)]"
            >
              撤销
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
