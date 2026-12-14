import { useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import {
TAX_SUBCATEGORY,
centsToDollarInput,
classifyLineItem,
parseSignedDollarsToCents,
specificContentSuggestion,
suggestExpenseCategory,
suggestSubcategory,
todayDate,
type LineItem,
type TxType,
} from "./lib";
import { useTaxonomy } from "./taxonomy";
import { ErrorNote, Segmented } from "./ui";

type Account = ApiResponse<typeof api, "getNetWorth">["accounts"][number];

const FIELDS = actionFields<typeof Actions>();

const TYPE_LABELS: Record<TxType, string> = {
  expense: "支出",
  income: "收入",
  transfer: "转账",
};

export function TxForm({
  accounts,
  onDone,
}: {
  accounts: Account[];
  onDone: () => void;
}) {
  const queryClient = useQueryClient();
  const { namesForType, subsFor, labelFor } = useTaxonomy();
  const [type, setType] = useState<TxType>("expense");
  const [isRefund, setIsRefund] = useState(false);
  const [amountText, setAmountText] = useState("");
  const [category, setCategory] = useState<string>("Uncategorized");
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [subcategory, setSubcategory] = useState<string>("");
  const [subcategoryTouched, setSubcategoryTouched] = useState(false);
  const [lineRows, setLineRows] = useState<
    { name: string; subcategory: string; quantity: string; amount: string }[]
  >([]);
  const [merchant, setMerchant] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(todayDate());
  const [accountId, setAccountId] = useState<string>("");
  const [toAccountId, setToAccountId] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: async (payload: Parameters<typeof api.addTransaction>[0]) =>
      await api.addTransaction(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      onDone();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "保存失败，请重试"),
  });

  function changeType(next: TxType) {
    setType(next);
    if (next !== "expense") setIsRefund(false);
    setCategoryTouched(false);
    setSubcategoryTouched(false);
    setLineRows([]);
    if (next === "expense") {
      const specific = specificContentSuggestion(merchant, note);
      const c =
        specific?.category ??
        suggestExpenseCategory(merchant, note) ??
        "Uncategorized";
      setCategory(c);
      setSubcategory(
        specific?.subcategory || suggestSubcategory(c, merchant, note),
      );
    } else {
      const c = namesForType(next)[0] ?? "Uncategorized";
      setCategory(c);
      setSubcategory("");
    }
  }

  function changeCategory(next: string) {
    setCategory(next);
    setCategoryTouched(true);
    setSubcategory(suggestSubcategory(next, merchant, note));
    setSubcategoryTouched(false);
    setLineRows((rows) =>
      rows.map((r) => ({
        ...r,
        subcategory: subsFor(next).includes(r.subcategory)
          ? r.subcategory
          : classifyLineItem(r.name, next),
      })),
    );
  }

  // Smart default: while the user has not picked a category themselves,
  // leaving the merchant/note field applies the keyword suggestion
  // (LCBO → 酒水, Tim Hortons → Dining, Costco 热狗 → Dining, …).
  // Once they choose a category manually it is never overridden.
  const specificSuggestion =
    type === "expense" ? specificContentSuggestion(merchant, note) : null;
  const suggestion =
    specificSuggestion?.category ??
    (type === "expense" ? suggestExpenseCategory(merchant, note) : null);
  function applySuggestion() {
    if (type === "expense" && !categoryTouched) {
      const specific = specificContentSuggestion(merchant, note);
      const s = specific?.category ?? suggestExpenseCategory(merchant, note);
      if (s) {
        setCategory(s);
        if (!subcategoryTouched) {
          setSubcategory(
            specific?.subcategory || suggestSubcategory(s, merchant, note),
          );
        }
        return;
      }
    }
    if (!subcategoryTouched) {
      const s = suggestSubcategory(category, merchant, note);
      if (s) setSubcategory(s);
    }
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsedCents = parseSignedDollarsToCents(amountText);
    if (parsedCents === null || parsedCents === 0) {
      setError("金额格式不对，填数字就行，比如 59.23；退款可填负数或勾选退款冲销");
      return;
    }
    const refundFlag = type === "expense" && (isRefund || parsedCents < 0);
    if (parsedCents < 0 && type !== "expense") {
      setError("只有支出可以填负数（退款冲销），收入和转账请填正数");
      return;
    }
    const cents = refundFlag ? -Math.abs(parsedCents) : parsedCents;
    if (type === "transfer" && !toAccountId) {
      setError("转账要选一个转入账户");
      return;
    }
    if (type === "transfer" && accountId && accountId === toAccountId) {
      setError("转出和转入不能是同一个账户");
      return;
    }
    const lineItems: LineItem[] = [];
    for (const row of lineRows) {
      if (!row.name.trim() && !row.amount.trim()) continue;
      const parsedAmt = parseSignedDollarsToCents(row.amount);
      if (!row.name.trim() || parsedAmt === null) {
        setError("明细每一行都要有品名和金额");
        return;
      }
      const amt = refundFlag ? -Math.abs(parsedAmt) : parsedAmt;
      const qty = row.quantity.trim() ? Number(row.quantity) : undefined;
      if (qty !== undefined && (!Number.isFinite(qty) || qty <= 0)) {
        setError("明细数量要填正数");
        return;
      }
      lineItems.push({
        name: row.name.trim(),
        subcategory: row.subcategory,
        ...(qty !== undefined ? { quantity: qty } : {}),
        amountCents: amt,
      });
    }
    if (lineItems.length > 0) {
      const sum = lineItems.reduce((s, i) => s + i.amountCents, 0);
      if (sum !== cents) {
        setError(
          `明细合计 ${centsToDollarInput(sum)} 与总额 ${centsToDollarInput(cents)} 对不上，差 ${centsToDollarInput(Math.abs(sum - cents))}`,
        );
        return;
      }
    }
    setError(null);
    add.mutate({
      type,
      amountCents: cents,
      isRefund: refundFlag,
      refund: refundFlag,
      category,
      subcategory: lineItems.length > 0 ? "" : subcategory,
      lineItems,
      merchant: merchant.trim(),
      note: note.trim(),
      date,
      time: null,
      accountId: accountId ? Number(accountId) : null,
      toAccountId: type === "transfer" && toAccountId ? Number(toAccountId) : null,
    });
  }

  const inputCls =
    "w-full rounded-xl border-0 bg-[var(--surface-alt)] px-4 py-3 text-base text-[var(--text)] outline-none";
  const labelCls = "block text-sm text-[var(--dim)] mb-1";

  return (
    <form onSubmit={submit} className="bg-[var(--surface)] p-4">
      <div className="mb-4">
        <Segmented
          label="交易类型"
          value={type}
          onChange={changeType}
          options={(Object.keys(TYPE_LABELS) as TxType[]).map((t) => ({
            value: t,
            label: TYPE_LABELS[t],
          }))}
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="tx-amount" className={labelCls}>
            金额 (CAD)
          </label>
          <input
            id="tx-amount"
            aria-label="金额 (CAD)"
            inputMode="decimal"
            placeholder="0.00"
            value={amountText}
            onChange={(e) => setAmountText(e.target.value)}
            className={`${inputCls} tnum text-[22px] font-bold`}
          />
        </div>
        <div>
          <label htmlFor="tx-date" className={labelCls}>
            日期
          </label>
          <input
            id="tx-date"
            aria-label="日期"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={inputCls}
          />
        </div>
      </div>

      {type === "expense" && (
        <div className="mt-3 flex items-center justify-between gap-3">
          <span className="text-[15px] text-[var(--text)]">
            退款冲销（记为同类负支出，净额抵消，不算收入）
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={isRefund}
            aria-label="退款冲销"
            onClick={() => setIsRefund((v) => !v)}
            className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors ${
              isRefund ? "bg-[var(--positive)]" : "bg-[var(--surface-alt)]"
            }`}
          >
            <span
              aria-hidden
              className={`absolute top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow transition-all ${
                isRefund ? "left-[22px]" : "left-[2px]"
              }`}
            />
          </button>
        </div>
      )}

      <div className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="tx-category" className={labelCls}>
            分类
          </label>
          <select
            id="tx-category"
            aria-label="分类"
            value={category}
            onChange={(e) => changeCategory(e.target.value)}
            className={inputCls}
          >
            {namesForType(type).map((c) => (
              <option key={c} value={c}>
                {labelFor(c)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="tx-merchant" className={labelCls}>
            商户 / 对方
          </label>
          <input
            id="tx-merchant"
            aria-label="商户或对方"
            {...FIELDS.addTransaction.merchant}
            placeholder="比如 御膳房"
            value={merchant}
            onChange={(e) => setMerchant(e.target.value)}
            onBlur={applySuggestion}
            className={inputCls}
          />
        </div>
      </div>

      {suggestion && !categoryTouched && category === suggestion && (
        <p className="mt-2 text-sm text-[var(--dim)]">
          已按商户/备注智能建议分类为「{labelFor(suggestion)}
          {specificSuggestion?.subcategory
            ? ` · ${specificSuggestion.subcategory}`
            : ""}
          」，不对可以在上面改。
        </p>
      )}

      {type !== "transfer" && subsFor(category).length > 0 && (
        <div className="mt-3">
          <label htmlFor="tx-subcategory" className={labelCls}>
            小类（可选）
          </label>
          <select
            id="tx-subcategory"
            aria-label="小类"
            value={subcategory}
            onChange={(e) => {
              setSubcategory(e.target.value);
              setSubcategoryTouched(true);
            }}
            className={inputCls}
          >
            <option value="">未细分</option>
            {subsFor(category).map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <p className="mt-1 text-sm text-[var(--dim)]">
            填了逐件明细时，每件东西单独归小类，这里可以留空。
          </p>
        </div>
      )}

      {type !== "transfer" && (
        <div className="mt-3">
          <p className={labelCls}>逐件明细（可选，小票照着填）</p>
          {lineRows.map((row, i) => (
            <div key={i} className="mb-2 grid grid-cols-[1fr_auto] gap-2">
              <div className="grid grid-cols-2 gap-2">
                <input
                  aria-label={`明细 ${i + 1} 品名`}
                  placeholder="品名，如 五常大米"
                  value={row.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    setLineRows((rows) =>
                      rows.map((r, j) =>
                        j === i
                          ? {
                              ...r,
                              name,
                              subcategory:
                                r.subcategory ||
                                classifyLineItem(name, category),
                            }
                          : r,
                      ),
                    );
                  }}
                  className={inputCls}
                />
                <input
                  aria-label={`明细 ${i + 1} 金额`}
                  inputMode="decimal"
                  placeholder="金额"
                  value={row.amount}
                  onChange={(e) =>
                    setLineRows((rows) =>
                      rows.map((r, j) =>
                        j === i ? { ...r, amount: e.target.value } : r,
                      ),
                    )
                  }
                  className={`${inputCls} tnum`}
                />
                <select
                  aria-label={`明细 ${i + 1} 小类`}
                  value={row.subcategory}
                  onChange={(e) =>
                    setLineRows((rows) =>
                      rows.map((r, j) =>
                        j === i ? { ...r, subcategory: e.target.value } : r,
                      ),
                    )
                  }
                  className={inputCls}
                >
                  <option value="">未细分</option>
                  {subsFor(category).map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                  <option value={TAX_SUBCATEGORY}>{TAX_SUBCATEGORY}</option>
                </select>
                <input
                  aria-label={`明细 ${i + 1} 数量`}
                  inputMode="decimal"
                  placeholder="数量（可选）"
                  value={row.quantity}
                  onChange={(e) =>
                    setLineRows((rows) =>
                      rows.map((r, j) =>
                        j === i ? { ...r, quantity: e.target.value } : r,
                      ),
                    )
                  }
                  className={`${inputCls} tnum`}
                />
              </div>
              <button
                type="button"
                aria-label={`删除明细 ${i + 1}`}
                onClick={() =>
                  setLineRows((rows) => rows.filter((_, j) => j !== i))
                }
                className="px-2 text-sm text-[var(--dim)]"
              >
                删除
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              setLineRows((rows) => [
                ...rows,
                { name: "", subcategory: "", quantity: "", amount: "" },
              ])
            }
            className="text-sm text-[var(--accent)] underline underline-offset-4"
          >
            ＋ 加一行明细
          </button>
        </div>
      )}

      {type === "transfer" ? (
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="tx-from" className={labelCls}>
              转出账户
            </label>
            <select
              id="tx-from"
              aria-label="转出账户"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              className={inputCls}
            >
              <option value="">未指定</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tx-to" className={labelCls}>
              转入账户
            </label>
            <select
              id="tx-to"
              aria-label="转入账户"
              value={toAccountId}
              onChange={(e) => setToAccountId(e.target.value)}
              className={inputCls}
            >
              <option value="">请选择</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : (
        <div className="mt-3">
          <label htmlFor="tx-account" className={labelCls}>
            账户（可选）
          </label>
          <select
            id="tx-account"
            aria-label="账户"
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            className={inputCls}
          >
            <option value="">未指定</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="mt-3">
        <label htmlFor="tx-note" className={labelCls}>
          备注
        </label>
        <input
          id="tx-note"
          aria-label="备注"
          {...FIELDS.addTransaction.note}
          placeholder="补一句说明，可留空"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={applySuggestion}
          className={inputCls}
        />
      </div>

      {type === "transfer" && (
        <p className="mt-3 text-sm text-[var(--dim)]">
          转账只调整账户余额，不计入支出和收入。
        </p>
      )}
      <ErrorNote message={error} />
      <div className="mt-4 flex gap-2">
        <button
          type="submit"
          disabled={add.isPending}
          className="press-scale flex-1 rounded-full bg-[var(--accent)] px-4 py-3 text-[16px] font-semibold text-[var(--on-accent)] disabled:opacity-50"
        >
          {add.isPending ? "保存中…" : "保存"}
        </button>
        <button
          type="button"
          onClick={onDone}
          className="press-scale rounded-full bg-[var(--surface-alt)] px-5 py-3 text-[16px] font-semibold text-[var(--text)]"
        >
          取消
        </button>
      </div>
    </form>
  );
}
