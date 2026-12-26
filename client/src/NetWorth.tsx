// 净值 (design-review P0/P1): independent header with a glass + button, an iOS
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
import { api } from "./api";
import {
  centsToDollarInput,
  currentMonth,
  fmtMoney,
  parseDollarsToCents,
  shiftMonth,
  type AccountKind,
} from "./lib";
import { BottomSheet, ErrorNote, Money } from "./ui";
import { invalidateAccounts } from "./queries";

// Explicit shapes mirroring the server's accountOut / getNetWorth
// response (the derived ApiResponse type collapses to never under
// the standalone SDK shim, which would hide real field typos).
type Account = {
  id: number;
  name: string;
  kind: AccountKind;
  balanceCents: number;
  openingDate: string | null;
  dueCents: number;
  dueDate: string | null;
  overdue: boolean;
  latestStatement: {
    id: number;
    accountId: number;
    statementDate: string;
    dueDate: string;
    balanceCents: number;
    minimumDueCents: number | null;
  } | null;
};
type NetWorth = {
  netWorthCents: number | null;
  cashCents: number;
  investmentCents: number;
  creditCardCents: number;
  liabilityCents: number;
  accounts: Account[];
};

const FIELDS = actionFields<typeof Actions>();

const KIND_ORDER: AccountKind[] = ["cash", "investment", "credit_card", "liability"];

const KIND_ZH: Record<AccountKind, string> = {
  cash: "现金",
  investment: "投资",
  credit_card: "信用卡",
  liability: "负债",
};

const KIND_FORM_LABELS: Record<AccountKind, string> = {
  cash: "现金",
  investment: "投资",
  credit_card: "信用卡",
  liability: "负债",
};

/** Account-kind colors: titanium family for assets (§1.9 net worth
 * only), neutral/danger for liabilities. Orange stays pending-only. */
const KIND_COLOR: Record<AccountKind, string> = {
  cash: "var(--networth)",
  investment: "color-mix(in srgb, var(--networth) 55%, var(--surface-2))",
  credit_card: "var(--label-3)",
  liability: "var(--danger)",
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
        borderRadius: size >= 40 ? "var(--r-tile)" : "var(--r-cell)",
        background: color,
      }}
    >
      <Icon size={size * 0.55} color="var(--on-accent)" strokeWidth={2} />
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
  const refresh = () => invalidateAccounts(queryClient);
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
        className="press-row flex min-h-11 w-full items-center gap-3 px-4 py-3 text-left"
      >
        <KindIcon kind={account.kind} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body font-medium text-[var(--label)]">
            {account.name}
          </span>
          <span className="mt-0.5 block text-footnote text-[var(--label-2)]">
            {KIND_ZH[account.kind]}
            {account.dueCents > 0 && (
              <span
                style={
                  account.overdue ? { color: "var(--danger-text)" } : undefined
                }
              >
                {" · 待付 "}
                <Money cents={account.dueCents} />
                {account.dueDate
                  ? ` · ${Number.parseInt(account.dueDate.slice(5, 7), 10)}月${Number.parseInt(account.dueDate.slice(8), 10)}日到期`
                  : ""}
                {account.overdue ? " · 已逾期" : ""}
              </span>
            )}
          </span>
        </span>
        <Money
          cents={shown}
          tier="row"
          tone={shown < 0 ? "negative" : "expense"}
        />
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
              className="tnum min-h-11 w-32 rounded-lg border border-transparent px-2 py-1.5 text-callout text-[var(--label)]"
              style={{ background: "var(--surface-2)" }}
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
              className="min-h-11 rounded-full bg-[var(--accent)] px-3 py-1.5 text-callout font-medium text-[var(--on-accent)] disabled:opacity-50"
            >
              更新余额
            </button>
            {confirmingDelete ? (
              <span className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => remove.mutate()}
                  className="min-h-11 rounded-full px-3 py-1.5 text-callout font-medium text-[var(--on-accent)]"
                  style={{ background: "var(--danger)" }}
                >
                  确认删除
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  className="min-h-11 px-1 text-callout text-[var(--label-2)]"
                >
                  取消
                </button>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="min-h-11 px-2 py-1.5 text-callout text-[var(--label-2)]"
              >
                删除账户
              </button>
            )}
          </div>
          <p className="mt-1 text-footnote text-[var(--label-2)]">
            把余额对齐到真实数字（信用卡/负债填当前欠款）。
          </p>
          <ErrorNote message={error} />
          {(account.kind === "credit_card" ||
            account.kind === "liability") && (
            <>
              <StatementForm account={account} />
              <AttachForm account={account} />
            </>
          )}
        </div>
      )}
    </li>
  );
}


// ---------- statement entry + bulk attach (payable accounts) ----------

function StatementForm({ account }: { account: Account }) {
  const queryClient = useQueryClient();
  const [balanceText, setBalanceText] = useState("");
  const [statementDate, setStatementDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [minimumText, setMinimumText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const record = useMutation({
    mutationFn: async (args: Parameters<typeof api.recordStatement>[0]) =>
      await api.recordStatement(args),
    onSuccess: () => {
      invalidateAccounts(queryClient);
      setDone(true);
      setError(null);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "录入失败"),
  });

  const inputCls =
    "tnum min-h-11 w-full rounded-lg border border-transparent px-2 py-1.5 text-callout text-[var(--label)]";
  const inputStyle = { background: "var(--surface-2)" };
  return (
    <div className="mt-3">
      <p className="text-callout font-medium text-[var(--label)]">录入账单</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="block">
          <span className="mb-1 block text-footnote text-[var(--label-2)]">
            账单余额
          </span>
          <input
            aria-label="账单余额"
            inputMode="decimal"
            placeholder="0.00"
            value={balanceText}
            onChange={(e) => setBalanceText(e.target.value)}
            className={inputCls}
            style={inputStyle}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-footnote text-[var(--label-2)]">
            最低还款（可选）
          </span>
          <input
            aria-label="最低还款"
            inputMode="decimal"
            placeholder="全额"
            value={minimumText}
            onChange={(e) => setMinimumText(e.target.value)}
            className={inputCls}
            style={inputStyle}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-footnote text-[var(--label-2)]">
            账单日
          </span>
          <input
            aria-label="账单日"
            type="date"
            value={statementDate}
            onChange={(e) => setStatementDate(e.target.value)}
            className={inputCls}
            style={inputStyle}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-footnote text-[var(--label-2)]">
            到期日
          </span>
          <input
            aria-label="到期日"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className={inputCls}
            style={inputStyle}
          />
        </label>
      </div>
      <button
        type="button"
        disabled={record.isPending}
        onClick={() => {
          const balance = parseDollarsToCents(balanceText);
          const minimum =
            minimumText.trim() === ""
              ? null
              : parseDollarsToCents(minimumText);
          if (balance === null || balance < 0) {
            setError("账单余额填数字金额");
            return;
          }
          if (minimumText.trim() !== "" && (minimum === null || minimum < 0)) {
            setError("最低还款填数字金额，或留空表示全额");
            return;
          }
          if (!statementDate || !dueDate) {
            setError("账单日和到期日都要填");
            return;
          }
          setDone(false);
          record.mutate({
            accountId: account.id,
            statementDate,
            dueDate,
            balanceCents: balance,
            minimumDueCents: minimum,
          });
        }}
        className="mt-2 min-h-11 rounded-full bg-[var(--accent)] px-4 py-1.5 text-callout font-medium text-[var(--on-accent)] disabled:opacity-50"
      >
        保存账单
      </button>
      {done && (
        <span className="ml-2 text-callout text-[var(--label-2)]">已保存</span>
      )}
      <ErrorNote message={error} />
    </div>
  );
}

function AttachForm({ account }: { account: Account }) {
  const queryClient = useQueryClient();
  const [keyword, setKeyword] = useState(account.name);
  const [found, setFound] = useState<number[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(0);

  const attach = useMutation({
    mutationFn: async (ids: number[]) =>
      await api.attachTransactionsToAccount({
        transactionIds: ids,
        accountId: account.id,
      }),
    onSuccess: (r) => {
      invalidateAccounts(queryClient);
      setDone(r.updated);
      setFound(null);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "挂账失败"),
  });

  return (
    <div className="mt-3">
      <p className="text-callout font-medium text-[var(--label)]">
        把已有消费挂到此账户
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          aria-label="商户关键词"
          value={keyword}
          onChange={(e) => {
            setKeyword(e.target.value);
            setFound(null);
            setDone(0);
          }}
          className="min-h-11 w-40 rounded-lg border border-transparent px-2 py-1.5 text-callout text-[var(--label)]"
          style={{ background: "var(--surface-2)" }}
        />
        <button
          type="button"
          onClick={async () => {
            setError(null);
            setDone(0);
            try {
              const r = await api.searchTransactions({ query: keyword.trim() });
              setFound(
                r.items
                  .filter(
                    (t) =>
                      t.type === "expense" &&
                      t.accountId === null &&
                      t.status === "confirmed",
                  )
                  .map((t) => t.id),
              );
            } catch (e) {
              setError(e instanceof Error ? e.message : "搜索失败");
            }
          }}
          className="min-h-11 rounded-full px-4 py-1.5 text-callout font-medium text-[var(--label)]"
          style={{ background: "var(--surface-2)" }}
        >
          查找未挂账消费
        </button>
        {found !== null &&
          (found.length > 0 ? (
            <button
              type="button"
              disabled={attach.isPending}
              onClick={() => attach.mutate(found)}
              className="min-h-11 rounded-full bg-[var(--accent)] px-4 py-1.5 text-callout font-medium text-[var(--on-accent)] disabled:opacity-50"
            >
              挂账 {found.length} 笔
            </button>
          ) : (
            <span className="text-callout text-[var(--label-2)]">
              没有未挂账的
            </span>
          ))}
        {done > 0 && (
          <span className="text-callout text-[var(--label-2)]">
            已挂账 {done} 笔
          </span>
        )}
      </div>
      <ErrorNote message={error} />
    </div>
  );
}

// ---------- add account ----------

function AddAccountForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<AccountKind>("cash");
  const [balanceText, setBalanceText] = useState("");
  const [openingDate, setOpeningDate] = useState("");
  const [error, setError] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: async (args: Parameters<typeof api.addAccount>[0]) =>
      await api.addAccount(args),
    onSuccess: () => {
      invalidateAccounts(queryClient);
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
    add.mutate({
      name: name.trim(),
      kind,
      openingBalanceCents: cents,
      openingDate: openingDate || null,
    });
  }

  const inputCls =
    "min-h-11 w-full rounded-[var(--r-inset)] border border-transparent px-3 py-2 text-body text-[var(--label)]";
  const inputStyle = { background: "var(--surface-2)" };
  return (
    <form onSubmit={submit}>
      <h3 className="text-body font-semibold text-[var(--label)]">新增账户</h3>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="acct-name" className="mb-1 block text-callout text-[var(--label-2)]">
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
          <label htmlFor="acct-kind" className="mb-1 block text-callout text-[var(--label-2)]">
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
          <label htmlFor="acct-balance" className="mb-1 block text-callout text-[var(--label-2)]">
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
      <div className="mt-3">
        <label htmlFor="acct-opening-date" className="mb-1 block text-callout text-[var(--label-2)]">
          余额截至日期（可选）
        </label>
        <input
          id="acct-opening-date"
          aria-label="余额截至日期"
          type="date"
          value={openingDate}
          onChange={(e) => setOpeningDate(e.target.value)}
          className={`${inputCls} tnum sm:w-56`}
          style={inputStyle}
        />
      </div>
      <p className="mt-2 text-callout text-[var(--label-2)]">
        信用卡和负债填目前欠款金额；填了截至日期，只有那天之后的账会增减余额。
      </p>
      <ErrorNote message={error} />
      <div className="mt-3 flex gap-2">
        <button
          type="submit"
          disabled={add.isPending}
          className="press-scale min-h-11 rounded-full bg-[var(--accent)] px-5 py-2 font-medium text-[var(--on-accent)] disabled:opacity-50"
        >
          {add.isPending ? "添加中…" : "添加账户"}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="press-scale min-h-11 rounded-full px-4 py-2 text-[var(--label-2)]"
          style={{ background: "var(--surface-2)" }}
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
  const first = snapshots[0];
  const last = snapshots[snapshots.length - 1];
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="近几个月净值走势">
        <path
          d={d}
          fill="none"
          stroke="var(--networth)"
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {first && (
          <text
            x={pad}
            y={Math.max(12, py(first.netWorthCents) - 8)}
            fontSize="12"
            fill="var(--label-2)"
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
              fill="var(--networth)"
              stroke="var(--surface)"
              strokeWidth={2}
            />
            <text
              x={W - pad}
              y={Math.max(12, py(last.netWorthCents) - 8)}
              textAnchor="end"
              fontSize="12"
              fill="var(--label-2)"
            >
              {fmtMoney(last.netWorthCents)}
            </text>
          </>
        )}
      </svg>
      <div className="flex items-center justify-between text-caption" style={{ color: "var(--label-3)" }}>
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
        <h3 className="text-callout font-semibold text-[var(--label)]">{title}</h3>
        <p className="tnum text-callout font-semibold text-[var(--label)]">
          <Money cents={total} />
        </p>
      </div>
      <div
        className="mt-2 flex h-3.5 w-full gap-[2px] overflow-hidden rounded-full"
        style={{ background: "var(--surface-2)" }}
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
          <li key={x.kind} className="flex items-center gap-2 text-footnote">
            <span
              aria-hidden
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: KIND_COLOR[x.kind] }}
            />
            <span className="flex-1 text-[var(--label-2)]">{KIND_ZH[x.kind]}</span>
            <Money cents={x.cents} />
            <span className="tnum w-12 text-right text-[var(--label-2)]">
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

  const data = netWorth.data as NetWorth | undefined;
  const hasAccounts = (data?.accounts.length ?? 0) > 0;

  // Record this month's real reading once per page open, but only
  // when a net worth exists — with no asset account there is nothing
  // to record (the server also refuses to write in that case).
  const hasNetWorth = data?.netWorthCents != null;
  useEffect(() => {
    if (hasNetWorth && !recordedRef.current) {
      recordedRef.current = true;
      record.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasNetWorth]);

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
        <h1 className="text-title-l font-bold leading-tight text-[var(--label)]">
          净值
        </h1>
        <button
          type="button"
          aria-label="添加账户"
          aria-expanded={showAdd}
          onClick={() => setShowAdd((v) => !v)}
          className="glass press-scale flex h-11 w-11 items-center justify-center rounded-full text-[var(--label)]"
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
          <p role="alert" className="text-callout" style={{ color: "var(--danger-text)" }}>
            净值加载失败，切换页面重试。
          </p>
        </section>
      ) : !hasAccounts ? (
        <>
          <div className="card mt-4 px-4 py-6 text-center">
            <p className="text-callout text-[var(--label-2)]">
              添加银行卡、投资与信用卡，自动汇总资产负债
            </p>
            <button
              type="button"
              aria-expanded={showAdd}
              onClick={() => setShowAdd(true)}
              className="press-scale mt-4 min-h-11 rounded-full bg-[var(--accent)] px-6 py-3 text-body font-semibold text-[var(--on-accent)]"
            >
              添加第一个账户
            </button>
          </div>
        </>
      ) : (
        <>
          <section
            aria-label="净资产"
            className="card mt-4 p-4"
            style={{ background: "var(--networth-surface)" }}
          >
            <p
              className="text-callout font-medium"
              style={{ color: "var(--on-accent)" }}
            >
              {data.netWorthCents !== null ? "净资产 (CAD)" : "负债小计 (CAD)"}
            </p>
            <p className="mt-1">
              <Money
                cents={data.netWorthCents ?? liabilityTotal}
                tier="hero"
                tone="on-brand"
              />
            </p>
            {data.netWorthCents !== null && monthDelta !== null && (
              <p className="mt-2">
                <span
                  className="tnum inline-flex items-center rounded-full px-2.5 py-1 text-footnote font-semibold"
                  style={{
                    background:
                      "color-mix(in srgb, var(--on-accent) 18%, transparent)",
                    color: "var(--on-accent)",
                  }}
                >
                  本月{" "}
                  <Money
                    cents={monthDelta}
                    tone="on-brand"
                    sign="always"
                  />
                  {monthDeltaPct !== null &&
                    `（${monthDeltaPct >= 0 ? "+" : ""}${monthDeltaPct.toFixed(1)}%）`}
                </span>
              </p>
            )}
          </section>

          <section aria-label="净值走势" className="card mt-3 p-4">
            <h2 className="text-body font-semibold text-[var(--label)]">
              净值走势
            </h2>
            {snapshots.length >= 2 ? (
              <div className="mt-3">
                <HistoryChart snapshots={snapshots.slice(-6)} />
              </div>
            ) : (
              <p className="mt-2 text-callout text-[var(--label-2)]">
                下个月起出现走势
              </p>
            )}
            <div className="mt-4 grid grid-cols-2 gap-2">
              {gridCells.map((cell) => (
                <div
                  key={cell.kind}
                  className="rounded-[var(--r-inset)] px-3.5 py-3"
                  style={{ background: "var(--surface-2)" }}
                >
                  <p className="flex items-center gap-1.5 text-footnote text-[var(--label-2)]">
                    <span
                      aria-hidden
                      className="h-2 w-2 rounded-full"
                      style={{ background: KIND_COLOR[cell.kind] }}
                    />
                    {KIND_ZH[cell.kind]}
                  </p>
                  <p className="mt-1">
                    <Money
                      cents={!cell.asset ? -cell.cents : cell.cents}
                      tier="row"
                      tone={
                        !cell.asset && cell.cents > 0
                          ? "negative"
                          : "expense"
                      }
                    />
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section aria-label="资产与负债构成" className="card mt-3 space-y-5 p-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="text-body font-semibold text-[var(--label)]">
                资产与负债
              </h2>
              {data.cashCents + data.investmentCents > 0 && (
                <span className="tnum text-footnote text-[var(--label-2)]">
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
              <p className="text-callout text-[var(--label-2)]">暂无资产</p>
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
              <p className="text-callout text-[var(--label-2)]">无负债</p>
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
                  <h2 className="text-footnote font-semibold text-[var(--label-2)]">
                    {KIND_ZH[kind]}
                  </h2>
                  <p className="text-footnote">
                    <Money
                      cents={groupTotal}
                      tone={groupTotal < 0 ? "negative" : "muted"}
                    />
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
        <BottomSheet label="新增账户" onClose={() => setShowAdd(false)}>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
            <AddAccountForm onDone={() => setShowAdd(false)} />
          </div>
        </BottomSheet>
      )}
    </div>
  );
}
