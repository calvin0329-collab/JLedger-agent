// Shared building blocks for the iOS-style redesign: category icon tiles,
// segmented controls, glass buttons, pending tags, and the
// category/subcategory pickers reused by the inbox and flow pages.

import {
  useEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import {
  Baby,
  BookOpen,
  Briefcase,
  Car,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clapperboard,
  Coffee,
  Coins,
  Dumbbell,
  Gamepad2,
  Gift,
  GraduationCap,
  Hammer,
  Heart,
  Home,
  Music,
  PawPrint,
  Pill,
  Plane,
  Repeat,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Tag,
  UtensilsCrossed,
  Wine,
  Wrench,
  Zap,
  type LucideProps,
} from "lucide-react";
import type { ApiResponse } from "./api";
import type { api } from "./api";
import {
  TAX_SUBCATEGORY,
  fmtMoney,
  currentMonth,
  monthTitle,
  shiftMonth,
  type TxType,
} from "./lib";
import { useTaxonomy } from "./taxonomy";

export type Tx = ApiResponse<typeof api, "listTransactions">["items"][number];
export type Account = ApiResponse<typeof api, "getNetWorth">["accounts"][number];

const ICONS: Record<string, ComponentType<LucideProps>> = {
  home: Home,
  cart: ShoppingCart,
  utensils: UtensilsCrossed,
  wine: Wine,
  car: Car,
  zap: Zap,
  bag: ShoppingBag,
  pill: Pill,
  plane: Plane,
  clapper: Clapperboard,
  tag: Tag,
  briefcase: Briefcase,
  coins: Coins,
  repeat: Repeat,
  paw: PawPrint,
  graduation: GraduationCap,
  hammer: Hammer,
  baby: Baby,
  dumbbell: Dumbbell,
  gift: Gift,
  music: Music,
  wrench: Wrench,
  heart: Heart,
  book: BookOpen,
  shirt: Shirt,
  gamepad: Gamepad2,
  coffee: Coffee,
  sparkles: Sparkles,
};

/** Category tile: palette color at 18% opacity behind a glyph in the
 * full category color (Neon P1-8). `colorOverride` lets aggregate
 * charts fold rank 6+ into grey "其他". */
export function CategoryIcon({
  category,
  size = 32,
  colorOverride,
}: {
  category: string;
  size?: number;
  colorOverride?: string;
}) {
  const { metaFor } = useTaxonomy();
  const meta = metaFor(category);
  const color = colorOverride ?? meta.color;
  const Icon = ICONS[meta.icon] ?? Tag;
  return (
    <span
      aria-hidden
      className="flex shrink-0 items-center justify-center"
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.28,
        background: `color-mix(in srgb, ${color} 18%, transparent)`,
      }}
    >
      <Icon size={size * 0.55} color={color} strokeWidth={2} />
    </span>
  );
}

/** KPI amount: tabular figures, the $ shrunk to 65% and the decimals
 * to 70%, both dimmed, so the integer part carries the headline. */
export function KpiMoney({
  cents,
  prefix = "",
}: {
  cents: number;
  prefix?: string;
}) {
  const formatted = fmtMoney(cents);
  const negative = formatted.startsWith("−");
  const body = negative ? formatted.slice(1) : formatted;
  const [dollars = "$0", decimals = "00"] = body.split(".");
  const integer = dollars.startsWith("$") ? dollars.slice(1) : dollars;
  return (
    <span className="tnum whitespace-nowrap">
      {(prefix || negative) && (
        <span style={{ fontSize: "0.65em", opacity: 0.65 }}>
          {prefix}
          {negative ? "−" : ""}
        </span>
      )}
      <span style={{ fontSize: "0.65em", opacity: 0.65 }}>$</span>
      {integer}
      <span style={{ fontSize: "0.7em", opacity: 0.65 }}>.{decimals}</span>
    </span>
  );
}

export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="segmented"
      style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function PendingTag() {
  return (
    <span
      className="ml-2 inline-block shrink-0 rounded-full px-2 py-0.5 align-middle text-xs font-medium"
      style={{ background: "var(--warn-soft)", color: "var(--warn-text)" }}
    >
      待核实
    </span>
  );
}

/** Category <select> styled as the mock's capsule chip. Options come
 * from the live taxonomy and show display names. */
export function CategoryChipSelect({
  tx,
  onChange,
  ariaLabel,
}: {
  tx: Tx;
  onChange: (category: string) => void;
  ariaLabel: string;
}) {
  const { forType, metaFor } = useTaxonomy();
  const meta = metaFor(tx.category);
  const options = forType(tx.type as TxType);
  return (
    <span
      className="relative inline-flex items-center rounded-full"
      style={{
        background: `color-mix(in srgb, ${meta.color} 18%, transparent)`,
      }}
    >
      <select
        aria-label={ariaLabel}
        value={tx.category}
        onChange={(e) => onChange(e.target.value)}
        className="cursor-pointer appearance-none rounded-full bg-transparent py-1.5 pl-3 pr-7 text-sm font-medium"
        style={{ color: `color-mix(in srgb, ${meta.color} 72%, var(--text))` }}
      >
        {!options.some((c) => c.name === tx.category) && (
          <option value={tx.category}>{tx.category}</option>
        )}
        {options.map((c) => (
          <option key={c.name} value={c.name}>
            {c.displayName}
          </option>
        ))}
      </select>
      <ChevronDown
        size={14}
        aria-hidden
        className="pointer-events-none absolute right-2.5 text-[var(--dim)]"
      />
    </span>
  );
}

/** Subcategory picker for a row without split line items. When the row
 * is subdivided by its line items there is no single row subcategory to
 * pick — the grouped detail below the picker carries the split — so a
 * multi-subcategory receipt renders nothing here; a receipt whose items
 * all share one subcategory shows that subcategory as a plain chip. */
export function SubcategoryPicker({
  tx,
  onChange,
}: {
  tx: Tx;
  onChange: (subcategory: string) => void;
}) {
  const { subsFor } = useTaxonomy();
  const itemSubs = [
    ...new Set(
      tx.lineItems
        .map((i) => i.subcategory)
        .filter((s) => s !== "" && s !== TAX_SUBCATEGORY),
    ),
  ];
  if (itemSubs.length >= 2) return null;
  if (itemSubs.length === 1 && tx.subcategory === "") {
    return (
      <span
        className="inline-flex items-center rounded-full px-3 py-1.5 text-sm"
        style={{ background: "var(--surface-alt)", color: "var(--text)" }}
      >
        {itemSubs[0]}
      </span>
    );
  }
  const subs = subsFor(tx.category);
  if (subs.length === 0) return null;
  return (
    <span
      className="relative inline-flex items-center rounded-full"
      style={{ background: "var(--surface-alt)" }}
    >
      <select
        aria-label={`小类 ${tx.merchant || tx.id}`}
        value={tx.subcategory}
        onChange={(e) => onChange(e.target.value)}
        className="cursor-pointer appearance-none rounded-full bg-transparent py-1.5 pl-3 pr-7 text-sm text-[var(--text)]"
      >
        <option value="">待细分</option>
        {subs.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      <ChevronDown
        size={14}
        aria-hidden
        className="pointer-events-none absolute right-2.5 text-[var(--dim)]"
      />
    </span>
  );
}

/** Glass month capsule (spec 01): tap to open a month picker panel. */
export function MonthCapsule({
  month,
  onChange,
}: {
  month: string;
  onChange: (month: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const now = currentMonth();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);
  const options: string[] = [];
  for (let i = 0; i < 12; i++) options.push(shiftMonth(now, -i));
  if (!options.includes(month)) options.unshift(month);
  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`选择月份，当前 ${monthTitle(month)}`}
        onClick={() => setOpen((v) => !v)}
        className="glass press-scale flex items-center gap-1 rounded-full px-5 py-2.5 text-[17px] font-semibold text-[var(--text)]"
      >
        {monthTitle(month)}
        <ChevronDown size={14} aria-hidden className="text-[var(--dim)]" />
      </button>
      {open && (
        <div className="glass absolute left-0 top-full z-30 mt-2 w-52 rounded-[20px] p-2">
          <div className="flex items-center justify-between px-1 pb-1">
            <button
              type="button"
              aria-label="上个月"
              onClick={() => onChange(shiftMonth(month, -1))}
              className="press-scale rounded-full px-3 py-1 text-[var(--dim)]"
            >
              <ChevronLeft size={18} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => {
                onChange(now);
                setOpen(false);
              }}
              className="text-sm font-medium text-[var(--accent)]"
            >
              回到本月
            </button>
            <button
              type="button"
              aria-label="下个月"
              disabled={month >= now}
              onClick={() => onChange(shiftMonth(month, 1))}
              className="press-scale rounded-full px-3 py-1 text-[var(--dim)] disabled:opacity-30"
            >
              <ChevronRight size={18} aria-hidden />
            </button>
          </div>
          <ul className="max-h-64 overflow-y-auto">
            {options.map((m) => (
              <li key={m}>
                <button
                  type="button"
                  aria-current={m === month ? "date" : undefined}
                  onClick={() => {
                    onChange(m);
                    setOpen(false);
                  }}
                  className={`press-row w-full rounded-xl px-3 py-2 text-left text-[15px] ${
                    m === month
                      ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent)]"
                      : "text-[var(--text)]"
                  }`}
                >
                  {monthTitle(m)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="mt-2 flex items-start gap-1 text-sm" style={{ color: "var(--danger-text)" }}>
      <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
      <span>{message}</span>
    </p>
  );
}

/** Bottom sheet as a real modal dialog: role="dialog" + aria-modal,
 * background scroll locked, Esc / overlay tap / drag-down to close,
 * focus trapped inside and returned to the opener on close. The
 * overlay tracks the visual viewport so the sheet (and its fixed
 * footer save button) stays above the on-screen keyboard. */
export function BottomSheet({
  label,
  onClose,
  children,
}: {
  label: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState<{ height: number; top: number } | null>(null);
  const [dragY, setDragY] = useState(0);
  const dragRef = useRef<{ startY: number; pointerId: number } | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Focus the sheet only when nothing inside claimed focus first
    // (the add-transaction form autofocuses its amount field).
    if (!sheetRef.current?.contains(document.activeElement)) {
      sheetRef.current?.focus({ preventScroll: true });
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== "Tab" || !sheetRef.current) return;
      const focusables = sheetRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    const vv = window.visualViewport;
    const syncViewport = () => {
      if (vv) setViewport({ height: vv.height, top: vv.offsetTop });
    };
    syncViewport();
    vv?.addEventListener("resize", syncViewport);
    vv?.addEventListener("scroll", syncViewport);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("keydown", onKeyDown);
      vv?.removeEventListener("resize", syncViewport);
      vv?.removeEventListener("scroll", syncViewport);
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, []);

  const maxHeight = viewport ? Math.floor(viewport.height * 0.94) : undefined;

  return (
    <div
      className="fixed inset-x-0 z-40 bg-black/40 backdrop-blur-[2px]"
      style={
        viewport
          ? { top: viewport.top, height: viewport.height }
          : { top: 0, bottom: 0 }
      }
      onClick={onClose}
    >
      <div className="pb-safe absolute inset-x-0 bottom-0 mx-auto w-full max-w-xl px-4">
        <div
          ref={sheetRef}
          role="dialog"
          aria-modal="true"
          aria-label={label}
          tabIndex={-1}
          className="sheet-enter mb-4 flex flex-col bg-[var(--surface)] shadow-2xl outline-none"
          style={{
            borderRadius: 20,
            maxHeight: maxHeight ?? "92dvh",
            transform: dragY > 0 ? `translateY(${dragY}px)` : undefined,
            transition: dragRef.current ? "none" : "transform 180ms ease",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            aria-hidden
            className="flex h-9 shrink-0 cursor-grab touch-none items-center justify-center active:cursor-grabbing"
            onPointerDown={(e) => {
              dragRef.current = { startY: e.clientY, pointerId: e.pointerId };
              e.currentTarget.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              const drag = dragRef.current;
              if (!drag || drag.pointerId !== e.pointerId) return;
              setDragY(Math.max(0, e.clientY - drag.startY));
            }}
            onPointerUp={(e) => {
              const drag = dragRef.current;
              dragRef.current = null;
              if (!drag) return;
              const dy = e.clientY - drag.startY;
              setDragY(0);
              if (dy > 90) onCloseRef.current();
            }}
            onPointerCancel={() => {
              dragRef.current = null;
              setDragY(0);
            }}
          >
            <span className="h-1 w-9 rounded-full bg-[var(--dim)]/40" />
          </div>
          <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        </div>
      </div>
    </div>
  );
}
