// 净值 (Neon P0/P1): independent header with a glass + button, an iOS
// native empty state when no account exists yet (no $0 shell), and —
// once accounts exist — the net-worth card with a 2×2 asset/liability
// grid, asset/liability stacked bars with legends, and inset-grouped
// account lists. The cash-flow Sankey is retired. Monthly snapshots are
// still recorded on open (only once accounts exist) and never backfilled.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, Landmark, Plus, TrendingUp, Wallet } from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import {
  centsToDollarInput,
  currentMonth,
  fmtMoney,
  parseDollarsToCents,
  shiftMonth,
  type AccountKind,
} from "./lib";
import { ErrorNote, KpiMoney } from "./ui";

type NetWorth = ApiResponse<typeof api, "getNetWorth">;
type Account = NetWorth["accounts"][number];

const FIELDS = actionFields<typeof Actions>();

const KIND_ORDER: AccountKind[] = ["cash", "investment", "credit_card", "liability"];

const KIND_ZH: Record<AccountKind, string> = {
  cash: "现金",
  investment: "投资",
  credit_card: "信用卡",
  liability: "负债",
};

const KIND_FORM_LABELS: Record<AccountKind, string> = {
  cash: "现金 Cash",
  investment: "投资 Investment",
  credit_card: "信用卡 Credit Card",
  liability: "负债 Liability",
};

/** Stacked-bar / icon colors (Neon P0-2). */
const KIND_COLOR: Record<AccountKind, string> = {
  cash: "var(--positive)",
  investment: "#0A84FF",
  credit_card: "var(--warn)",
  liability: "var(--expense)",
};

function KindIcon({ kind, size = 40 }: { kind: AccountKind; size?: number }) {
  const color = KIND_COLOR[kind];
  const Icon =
    kind === "cash"
      ? Landmark
      : kind === "investment"
        ? TrendingUp
        : kind === "credit_card"
          ? CreditCard
          : Wallet;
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

/** Displayed balance: credit cards and liabilities read as negative. */
function displayBalance(account: Account): number {
  return account.kind === "credit_card" || account.kind === "liability"
    ? -account.balanceCents
    : account.balanceCents;
}

// ---------- one account row ----------

function AccountRow({ account }: { account: Account }) {
  const queryClient = useQueryClient();
  const refresh = () => void queryClient.invalidateQueries();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const calibrate = useMutation({
    mutationFn: async (cents: number) =>
      await api.calibrateAccount({ id: account.id, balanceCents: cents }),
    onSuccess: () => {
      refresh();
      setOpen(false);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "校准失败"),
  });
  const remove = useMutation({
    mutationFn: async () => await api.deleteAccount({ id: account.id }),
    onSuccess: refresh,
    onError: (e) => setError(e instanceof Error ? e.message : "删除失败"),
  });

  const shown = displayBalance(account);
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${open ? "收起" : "更新余额"}账户 ${account.name}`}
        onClick={() => setOpen((v) => !v)}
        className="press-row flex w-full items-center gap-3 px-4 py-3 text-left"
      >
        <KindIcon kind={account.kind} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-medium text-[var(--text)]">
            {account.name}
          </span>
          <span className="mt-0.5 block text-[13px] text-[var(--dim)]">
            {KIND_ZH[account.kind]}
          </span>
        </span>
        <span
          className="tnum shrink-0 text-[17px] font-semibold"
          style={{ color: shown < 0 ? "var(--danger-text)" : "var(--text)" }}
        >
          {shown < 0 ? `−${fmtMoney(-shown)}` : fmtMoney(shown)}
        </span>
      </button>
      {open && (
        <div className="px-4 pb-3 pl-[68px]">
          <div className="flex flex-wrap items-center gap-2">
            <input
              aria-label={`${account.name} 实际余额`}
              inputMode="decimal"
              value={text}
              placeholder={centsToDollarInput(account.balanceCents)}
              onChange={(e) => setText(e.target.value)}
              className="tnum w-32 rounded-lg border border-transparent px-2 py-1.5 text-sm text-[var(--text)]"
              style={{ background: "var(--surface-alt)" }}
            />
            <button
              type="button"
              disabled={calibrate.isPending}
              onClick={() => {
                const cents = parseDollarsToCents(text);
                if (cents === null) {
                  setError("填数字金额（欠款填欠的数）");
                  return;
                }
                setError(null);
                calibrate.mutate(cents);
              }}
              className="rounded-full bg-[var(--accent)] px-3 py-1.5 text-sm font-medium text-[var(--on-accent)] disabled:opacity-50"
            >
              更新余额
            </button>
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
                onClick={() => setConfirmingDelete(true)}
                className="px-2 py-1.5 text-sm text-[var(--dim)]"
              >
                删除账户
              </button>
            )}
          </div>
          <p className="mt-1 text-[13px] text-[var(--dim)]">
            把余额对齐到真实数字（信用卡/负债填当前欠款）。
          </p>
          <ErrorNote message={error} />
        </div>
      )}
    </li>
  );
}

// ---------- add account ----------

function AddAccountForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<AccountKind>("cash");
  const [balanceText, setBalanceText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: async (args: Parameters<typeof api.addAccount>[0]) =>
      await api.addAccount(args),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      onDone();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "添加失败"),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError("给账户起个名字");
      return;
    }
    let cents = 0;
    if (balanceText.trim() !== "") {
      const parsed = parseDollarsToCents(balanceText);
      if (parsed === null) {
        setError("余额填数字，比如 1200.50");
        return;
      }
      cents = parsed;
    }
    setError(null);
    add.mutate({ name: name.trim(), kind, openingBalanceCents: cents });
  }

  const inputCls =
    "w-full rounded-xl border border-transparent px-3 py-2 text-base text-[var(--text)]";
  const inputStyle = { background: "var(--surface-alt)" };
  return (
    <form onSubmit={submit}>
      <h3 className="text-[17px] font-semibold text-[var(--text)]">新增账户</h3>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="acct-name" className="mb-1 block text-sm text-[var(--dim)]">
            名称
          </label>
          <input
            autoFocus
            id="acct-name"
            aria-label="账户名称"
            {...FIELDS.addAccount.name}
            placeholder="比如 RBC 支票账户"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputCls}
            style={inputStyle}
          />
        </div>
        <div>
          <label htmlFor="acct-kind" className="mb-1 block text-sm text-[var(--dim)]">
            类型
          </label>
          <select
            id="acct-kind"
            aria-label="账户类型"
            value={kind}
            onChange={(e) => setKind(e.target.value as AccountKind)}
            className={inputCls}
            style={inputStyle}
          >
            {KIND_ORDER.map((k) => (
              <option key={k} value={k}>
                {KIND_FORM_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="acct-balance" className="mb-1 block text-sm text-[var(--dim)]">
            当前余额 (CAD)
          </label>
          <input
            id="acct-balance"
            aria-label="当前余额 (CAD)"
            inputMode="decimal"
            placeholder="0.00"
            value={balanceText}
            onChange={(e) => setBalanceText(e.target.value)}
            className={`${inputCls} tnum`}
            style={inputStyle}
          />
        </div>
      </div>
      <p className="mt-2 text-sm text-[var(--dim)]">
        信用卡和负债填目前欠款金额；之后记的账会自动增减。
      </p>
      <ErrorNote message={error} />
      <div className="mt-3 flex gap-2">
        <button
          type="submit"
          disabled={add.isPending}
          className="press-scale rounded-full bg-[var(--accent)] px-5 py-2 font-medium text-[var(--on-accent)] disabled:opacity-50"
        >
          {add.isPending ? "添加中…" : "添加账户"}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="press-scale rounded-full px-4 py-2 text-[var(--dim)]"
          style={{ background: "var(--surface-alt)" }}
        >
          取消
        </button>
      </div>
    </form>
  );
}

// ---------- history chart ----------

function HistoryChart({
  snapshots,
}: {
  snapshots: { month: string; netWorthCents: number }[];
}) {
  const W = 320;
  const H = 110;
  const pad = 10;
  const values = snapshots.map((s) => s.netWorthCents);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const flat = max === min;
  const span = Math.max(1, max - min);
  const px = (i: number) =>
    snapshots.length === 1
      ? W / 2
      : pad + (i / (snapshots.length - 1)) * (W - pad * 2);
  const py = (v: number) =>
    flat ? H / 2 : H - pad - ((v - min) / span) * (H - pad * 2);
  const d = snapshots
    .map(
      (s, i) =>
        `${i === 0 ? "M" : "L"}${px(i).toFixed(1)},${py(s.netWorthCents).toFixed(1)}`,
    )
    .join(" ");
  const area =
    snapshots.length > 1
      ? `${d} L${px(snapshots.length - 1).toFixed(1)},${(H - pad).toFixed(1)} L${px(0).toFixed(1)},${(H - pad).toFixed(1)} Z`
      : "";
  const first = snapshots[0];
  const last = snapshots[snapshots.length - 1];
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="近几个月净值走势">
        <defs>
          <linearGradient id="nwFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--positive)" stopOpacity="0.18" />
            <stop offset="100%" stopColor="var(--positive)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {area ? <path d={area} fill="url(#nwFill)" stroke="none" /> : null}
        <path
          d={d}
          fill="none"
          stroke="var(--positive)"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {first && (
          <text
            x={pad}
            y={Math.max(12, py(first.netWorthCents) - 8)}
            fontSize="10"
            fill="var(--dim)"
          >
            {fmtMoney(first.netWorthCents)}
          </text>
        )}
        {last && (
          <>
            <circle
              cx={px(snapshots.length - 1)}
              cy={py(last.netWorthCents)}
              r={4}
              fill="var(--positive)"
              stroke="var(--surface)"
              strokeWidth={2}
            />
            <text
              x={W - pad}
              y={Math.max(12, py(last.netWorthCents) - 8)}
              textAnchor="end"
              fontSize="10"
              fill="var(--dim)"
            >
              {fmtMoney(last.netWorthCents)}
            </text>
          </>
        )}
      </svg>
      <div className="flex items-center justify-between text-xs" style={{ color: "var(--tertiary)" }}>
        {snapshots.map((s) => (
          <span key={s.month}>{Number.parseInt(s.month.slice(5), 10)}月</span>
        ))}
      </div>
    </div>
  );
}

// ---------- asset / liability stacked bars ----------

type Segment = { kind: AccountKind; cents: number };

function StackedBar({
  title,
  segments,
  scaleTotal,
}: {
  title: string;
  segments: Segment[];
  /** Shared scale so asset and liability bars compare by length. */
  scaleTotal?: number;
}) {
  const total = segments.reduce((s, x) => s + x.cents, 0);
  const positiveTotal = segments.reduce((s, x) => s + Math.max(0, x.cents), 0);
  const scale = Math.max(positiveTotal, scaleTotal ?? positiveTotal, 1);
  const visible = segments.filter((x) => x.cents > 0);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-[15px] font-semibold text-[var(--text)]">{title}</h3>
        <p className="tnum text-[15px] font-semibold text-[var(--text)]">
          {fmtMoney(total)}
        </p>
      </div>
      <div
        className="mt-2 flex h-3.5 w-full gap-[2px] overflow-hidden rounded-full"
        style={{ background: "var(--surface-alt)" }}
        role="img"
        aria-label={`${title}构成：${segments
          .map((x) => `${KIND_ZH[x.kind]} ${fmtMoney(x.cents)}`)
          .join("，")}`}
      >
        {visible.map((x) => (
          <span
            key={x.kind}
            aria-hidden
            className="h-full shrink-0 rounded-full"
            style={{
              width: `${(x.cents / scale) * 100}%`,
              background: KIND_COLOR[x.kind],
              minWidth: 6,
            }}
          />
        ))}
      </div>
      <ul className="mt-2.5 space-y-1.5">
        {segments.map((x) => (
          <li key={x.kind} className="flex items-center gap-2 text-[13px]">
            <span
              aria-hidden
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: KIND_COLOR[x.kind] }}
            />
            <span className="flex-1 text-[var(--dim)]">{KIND_ZH[x.kind]}</span>
            <span className="tnum text-[var(--text)]">{fmtMoney(x.cents)}</span>
            <span className="tnum w-12 text-right text-[var(--dim)]">
              {positiveTotal > 0
                ? `${((Math.max(0, x.cents) / positiveTotal) * 100).toFixed(1)}%`
                : "—"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- net worth tab ----------

export function NetWorthTab() {
  const queryClient = useQueryClient();
  const [showAdd, setShowAdd] = useState(false);
  const recordedRef = useRef(false);

  const netWorth = useQuery({
    queryKey: ["netWorth"],
    queryFn: () => api.getNetWorth({}),
  });
  const history = useQuery({
    queryKey: ["netWorthHistory"],
    queryFn: () => api.getNetWorthHistory({}),
  });
  const record = useMutation({
    mutationFn: async () => await api.recordNetWorthSnapshot({}),
    onSuccess: () =>
      void queryClient.invalidateQueries({ queryKey: ["netWorthHistory"] }),
  });

  const data = netWorth.data;
  const hasAccounts = (data?.accounts.length ?? 0) > 0;

  // Record this month's real reading once per page open, but only once
  // accounts exist — an empty ledger has no net worth to record.
  useEffect(() => {
    if (hasAccounts && !recordedRef.current) {
      recordedRef.current = true;
      record.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasAccounts]);

  const snapshots = history.data?.snapshots ?? [];
  const thisMonth = currentMonth();
  const prevMonth = shiftMonth(thisMonth, -1);
  const curSnap = snapshots.find((s) => s.month === thisMonth);
  const prevSnap = snapshots.find((s) => s.month === prevMonth);
  const monthDelta =
    curSnap && prevSnap ? curSnap.netWorthCents - prevSnap.netWorthCents : null;
  const monthDeltaPct =
    monthDelta !== null && prevSnap && prevSnap.netWorthCents !== 0
      ? (monthDelta / Math.abs(prevSnap.netWorthCents)) * 100
      : null;

  useEffect(() => {
    if (!showAdd) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowAdd(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [showAdd]);

  const liabilityTotal = data ? data.creditCardCents + data.liabilityCents : 0;

  const gridCells: { kind: AccountKind; cents: number; asset: boolean }[] = data
    ? [
        { kind: "cash", cents: data.cashCents, asset: true },
        { kind: "investment", cents: data.investmentCents, asset: true },
        { kind: "credit_card", cents: data.creditCardCents, asset: false },
        { kind: "liability", cents: data.liabilityCents, asset: false },
      ]
    : [];

  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-[34px] font-bold leading-tight text-[var(--text)]">
          净值
        </h1>
        <button
          type="button"
          aria-label="添加账户"
          aria-expanded={showAdd}
          onClick={() => setShowAdd((v) => !v)}
          className="glass press-scale flex h-11 w-11 items-center justify-center rounded-full text-[var(--text)]"
        >
          <Plus size={22} strokeWidth={2} aria-hidden />
        </button>
      </div>

      {netWorth.isPending ? (
        <section aria-label="净资产" className="card mt-4 p-4">
          <div className="space-y-3">
            <div className="skeleton h-5 w-24" />
            <div className="skeleton h-10 w-52" />
            <div className="skeleton h-24 w-full" />
          </div>
        </section>
      ) : netWorth.error || !data ? (
        <section aria-label="净资产" className="card mt-4 p-4">
          <p role="alert" className="text-sm" style={{ color: "var(--danger-text)" }}>
            净值加载失败，切换页面重试。
          </p>
        </section>
      ) : !hasAccounts ? (
        <>
          {/* iOS native empty state — no $0 shell */}
          <div className="flex flex-col items-center px-6 pb-4 pt-20 text-center">
            <span
              aria-hidden
              className="flex h-[72px] w-[72px] items-center justify-center rounded-full"
              style={{
                background:
                  "color-mix(in srgb, var(--accent) 18%, transparent)",
              }}
            >
              <Wallet size={34} strokeWidth={1.8} style={{ color: "var(--accent)" }} />
            </span>
            <h2 className="mt-5 text-xl font-bold text-[var(--text)]">
              开始追踪净资产
            </h2>
            <p className="mt-2 max-w-[280px] text-[15px] leading-snug text-[var(--dim)]">
              添加银行卡、投资与信用卡，自动汇总家庭资产负债。
            </p>
            <button
              type="button"
              aria-expanded={showAdd}
              onClick={() => setShowAdd(true)}
              className="press-scale mt-6 rounded-full bg-[var(--accent)] px-6 py-3 text-[17px] font-semibold text-[var(--on-accent)]"
            >
              添加首个账户
            </button>
          </div>
        </>
      ) : (
        <>
          <section aria-label="净资产" className="card mt-4 p-4">
            <p className="text-[13px] font-medium text-[var(--dim)]">
              净资产 (CAD)
            </p>
            <p
              className="mt-1 text-4xl font-bold tracking-tight"
              style={{
                color:
                  data.netWorthCents < 0
                    ? "var(--danger-text)"
                    : "var(--text)",
              }}
            >
              <KpiMoney cents={data.netWorthCents} />
            </p>
            {monthDelta !== null && (
              <p className="mt-2">
                <span
                  className="tnum inline-flex items-center rounded-full px-2.5 py-1 text-[13px] font-semibold"
                  style={{
                    background: `color-mix(in srgb, ${
                      monthDelta >= 0 ? "var(--positive)" : "var(--expense)"
                    } 15%, transparent)`,
                    color: monthDelta >= 0 ? "var(--positive)" : "var(--expense)",
                  }}
                >
                  本月 {monthDelta >= 0 ? "+" : "−"}
                  {fmtMoney(Math.abs(monthDelta))}
                  {monthDeltaPct !== null &&
                    `（${monthDeltaPct >= 0 ? "+" : ""}${monthDeltaPct.toFixed(1)}%）`}
                </span>
              </p>
            )}
            {snapshots.length >= 2 && (
              <div className="mt-3">
                <HistoryChart snapshots={snapshots.slice(-6)} />
              </div>
            )}
            <div className="mt-4 grid grid-cols-2 gap-2">
              {gridCells.map((cell) => (
                <div
                  key={cell.kind}
                  className="rounded-2xl px-3.5 py-3"
                  style={{ background: "var(--surface-alt)" }}
                >
                  <p className="flex items-center gap-1.5 text-[13px] text-[var(--dim)]">
                    <span
                      aria-hidden
                      className="h-2 w-2 rounded-full"
                      style={{
                        background: KIND_COLOR[cell.kind],
                      }}
                    />
                    {KIND_ZH[cell.kind]}
                  </p>
                  <p
                    className="tnum mt-1 text-[17px] font-semibold"
                    style={{
                      color:
                        !cell.asset && cell.cents > 0
                          ? "var(--danger-text)"
                          : "var(--text)",
                    }}
                  >
                    {!cell.asset && cell.cents > 0
                      ? `−${fmtMoney(cell.cents)}`
                      : fmtMoney(cell.cents)}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section aria-label="资产与负债构成" className="card mt-3 space-y-5 p-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-[17px] font-semibold text-[var(--text)]">
                资产与负债
              </h2>
              {data.cashCents + data.investmentCents > 0 && (
                <span className="tnum text-[13px] text-[var(--dim)]">
                  负债率{" "}
                  {Math.round(
                    (liabilityTotal /
                      (data.cashCents + data.investmentCents)) *
                      100,
                  )}
                  %
                </span>
              )}
            </div>
            {data.cashCents + data.investmentCents > 0 ? (
              <StackedBar
                title="资产"
                scaleTotal={Math.max(
                  data.cashCents + data.investmentCents,
                  liabilityTotal,
                )}
                segments={[
                  { kind: "cash", cents: data.cashCents },
                  { kind: "investment", cents: data.investmentCents },
                ]}
              />
            ) : (
              <p className="text-[15px] text-[var(--dim)]">暂无资产</p>
            )}
            {liabilityTotal > 0 ? (
              <StackedBar
                title="负债"
                scaleTotal={Math.max(
                  data.cashCents + data.investmentCents,
                  liabilityTotal,
                )}
                segments={[
                  { kind: "credit_card", cents: data.creditCardCents },
                  { kind: "liability", cents: data.liabilityCents },
                ]}
              />
            ) : (
              <p className="text-[15px] text-[var(--dim)]">无负债</p>
            )}
          </section>

          {/* inset-grouped account lists */}
          {KIND_ORDER.map((kind) => {
            const group = data.accounts.filter((a) => a.kind === kind);
            if (group.length === 0) return null;
            const groupTotal = group.reduce((s, a) => s + displayBalance(a), 0);
            return (
              <section key={kind} aria-label={`${KIND_ZH[kind]}账户`}>
                <div className="mt-6 flex items-baseline justify-between px-4">
                  <h2 className="text-[13px] font-semibold uppercase tracking-wide text-[var(--dim)]">
                    {KIND_ZH[kind]}
                  </h2>
                  <p
                    className="tnum text-[13px]"
                    style={{
                      color:
                        groupTotal < 0 ? "var(--danger-text)" : "var(--dim)",
                    }}
                  >
                    {groupTotal < 0
                      ? `−${fmtMoney(-groupTotal)}`
                      : fmtMoney(groupTotal)}
                  </p>
                </div>
                <div className="card mt-2 overflow-hidden">
                  <ul className="ios-list">
                    {group.map((a) => (
                      <AccountRow key={a.id} account={a} />
                    ))}
                  </ul>
                </div>
              </section>
            );
          })}
        </>
      )}

      {showAdd && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px]"
          onClick={() => setShowAdd(false)}
        >
          <div className="absolute inset-x-0 bottom-0 mx-auto w-full max-w-xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div
              className="max-h-[82vh] overflow-y-auto rounded-[28px] bg-[var(--surface)] p-4 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div
                aria-hidden
                className="mx-auto mb-3 h-1 w-9 rounded-full bg-[var(--dim)]/40"
              />
              <AddAccountForm onDone={() => setShowAdd(false)} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
