// 记一笔 (manual entry): merchant first, amount autofocused, and the
// smart category suggestion appears as a capsule the moment the
// merchant is typed — no waiting for blur. Subcategory, line items,
// account and note live behind 更多. A manual entry is confirmed
// immediately; it never goes through the review inbox.

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Sparkles } from "lucide-react";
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
import { invalidateTxAdded } from "./queries";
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
  const [moreOpen, setMoreOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  // Amount is the one field every entry needs — focus it on open so
  // the keyboard is ready before anything is tapped.
  useEffect(() => {
    amountRef.current?.focus({ preventScroll: true });
  }, []);

  const add = useMutation({
    mutationFn: async (payload: Parameters<typeof api.addTransaction>[0]) =>
      await api.addTransaction(payload),
    onSuccess: () => {
      invalidateTxAdded(queryClient);
      onDone();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "保存失败，请重试"),
  });

  // Instant smart suggestion, recomputed on every keystroke in the
  // merchant (or note) field. While the user has not picked a category
  // themselves it is applied live; once they choose manually it is
  // never overridden, and the capsule becomes a one-tap way back.
  const specificSuggestion =
    type === "expense" ? specificContentSuggestion(merchant, note) : null;
  const suggestion =
    specificSuggestion?.category ??
    (type === "expense" ? suggestExpenseCategory(merchant, note) : null);
  const suggestionSubcategory = suggestion
    ? specificSuggestion?.subcategory ||
      suggestSubcategory(suggestion, merchant, note)
    : "";

  useEffect(() => {
    if (type !== "expense" || categoryTouched) return;
    if (suggestion) {
      setCategory(suggestion);
      if (!subcategoryTouched) setSubcategory(suggestionSubcategory);
    } else if (merchant.trim() === "" && note.trim() === "") {
      setCategory("Uncategorized");
      if (!subcategoryTouched) setSubcategory("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [merchant, note, type, categoryTouched]);

  function applySuggestion() {
    if (!suggestion) return;
    setCategory(suggestion);
    setCategoryTouched(false);
    if (!subcategoryTouched) setSubcategory(suggestionSubcategory);
  }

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

  function submit(e: FormEvent) {
    e.preventDefault();
    const parsedCents = parseSignedDollarsToCents(amountText);
    if (parsedCents === null || parsedCents === 0) {
      setError("金额格式不对，填数字就行，比如 59.23；退款可填负数或勾选退款冲销");
      amountRef.current?.focus();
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
        setMoreOpen(true);
        return;
      }
      const amt = refundFlag ? -Math.abs(parsedAmt) : parsedAmt;
      const qty = row.quantity.trim() ? Number(row.quantity) : undefined;
      if (qty !== undefined && (!Number.isFinite(qty) || qty <= 0)) {
        setError("明细数量要填正数");
        setMoreOpen(true);
        return;
      }
      lineItems.push({
        name: row.name.trim(),
        // Dining: every line carries the one meal subcategory.
        subcategory: category === "Dining" ? subcategory : row.subcategory,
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
        setMoreOpen(true);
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
      // Dining keeps its meal even with line items (the whole receipt
      // unifies under it); other categories derive from the items.
      subcategory:
        lineItems.length > 0 && category !== "Dining" ? "" : subcategory,
      lineItems,
      merchant: merchant.trim(),
      note: note.trim(),
      date,
      postedDate: null,
      time: null,
      accountId: accountId ? Number(accountId) : null,
      toAccountId: type === "transfer" && toAccountId ? Number(toAccountId) : null,
    });
  }

  const inputCls =
    "w-full rounded-[var(--r-inset)] border-0 bg-[var(--surface-2)] px-4 py-3 text-body text-[var(--label)] outline-none";
  const labelCls = "block text-callout text-[var(--label-2)] mb-1";
  const suggestionApplied =
    suggestion !== null && category === suggestion && !categoryTouched;

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <Segmented
          label="交易类型"
          value={type}
          onChange={changeType}
          options={(Object.keys(TYPE_LABELS) as TxType[]).map((t) => ({
            value: t,
            label: TYPE_LABELS[t],
          }))}
        />
        <p className="mt-2 text-footnote text-[var(--label-2)]">
          自己记的直接入账，不进收件箱。
        </p>

        <div className="mt-3">
          <label htmlFor="tx-merchant" className={labelCls}>
            商户 / 对方
          </label>
          <input
            id="tx-merchant"
            aria-label="商户或对方"
            {...FIELDS.addTransaction.merchant}
            placeholder="比如 示例餐厅、Tim Hortons、LCBO"
            value={merchant}
            onChange={(e) => setMerchant(e.target.value)}
            className={inputCls}
          />
          {suggestion && (
            <button
              type="button"
              onClick={applySuggestion}
              aria-label={
                suggestionApplied
                  ? `已智能分类为${labelFor(suggestion)}${suggestionSubcategory ? ` ${suggestionSubcategory}` : ""}`
                  : `用智能建议分类：${labelFor(suggestion)}${suggestionSubcategory ? ` ${suggestionSubcategory}` : ""}`
              }
              aria-pressed={suggestionApplied}
              className="min-h-11 press-scale mt-2 inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-callout font-medium"
              style={
                suggestionApplied
                  ? {
                      background: "var(--accent-soft)",
                      color: "var(--accent)",
                    }
                  : {
                      background: "var(--surface-2)",
                      color: "var(--label)",
                    }
              }
            >
              {suggestionApplied ? (
                <Check size={15} strokeWidth={3} aria-hidden />
              ) : (
                <Sparkles size={15} aria-hidden />
              )}
              {suggestionApplied ? "已分到" : "建议分到"}「{labelFor(suggestion)}
              {suggestionSubcategory ? ` · ${suggestionSubcategory}` : ""}」
            </button>
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="tx-amount" className={labelCls}>
              金额 (CAD)
            </label>
            <input
              ref={amountRef}
              autoFocus
              id="tx-amount"
              aria-label="金额 (CAD)"
              inputMode="decimal"
              placeholder="0.00"
              value={amountText}
              onChange={(e) => setAmountText(e.target.value)}
              className={`${inputCls} tnum text-title-2 font-bold`}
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

        <div className="mt-3">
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

        {type === "expense" && (
          <div className="mt-3 flex items-center justify-between gap-3">
            <span className="text-callout text-[var(--label)]">
              退款冲销（记为同类负支出，净额抵消，不算收入）
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={isRefund}
              aria-label="退款冲销"
              onClick={() => setIsRefund((v) => !v)}
              className={`relative h-[44px] w-[64px] shrink-0 rounded-full transition-colors ${
                isRefund ? "bg-[var(--accent)]" : "bg-[var(--surface-2)]"
              }`}
            >
              <span
                aria-hidden
                className={`absolute top-[6px] h-[32px] w-[32px] rounded-full bg-[var(--progress-tick)] shadow transition-all ${
                  isRefund ? "left-[26px]" : "left-[6px]"
                }`}
              />
            </button>
          </div>
        )}

        {type === "transfer" && (
          <>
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
            <p className="mt-3 text-callout text-[var(--label-2)]">
              转账只调整账户余额，不计入支出和收入。
            </p>
          </>
        )}

        <button
          type="button"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((v) => !v)}
          className="min-h-11 press-row mt-4 flex w-full items-center justify-between rounded-[var(--r-inset)] px-4 py-3 text-left text-callout font-medium text-[var(--label)]"
          style={{ background: "var(--surface-2)" }}
        >
          更多（小类、明细、账户、备注）
          <ChevronDown
            size={18}
            aria-hidden
            className="text-[var(--label-2)] transition-transform"
            style={{ transform: moreOpen ? "rotate(180deg)" : undefined }}
          />
        </button>

        {moreOpen && (
          <div>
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
                <p className="mt-1 text-callout text-[var(--label-2)]">
                  {category === "Dining"
                    ? "吃饭按餐次分：选了餐次，整笔明细（含税费小费）都归这个餐次。"
                    : "填了逐件明细时，每件东西单独归小类，这里可以留空。"}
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
                      {category !== "Dining" && (
                        <select
                          aria-label={`明细 ${i + 1} 小类`}
                          value={row.subcategory}
                          onChange={(e) =>
                            setLineRows((rows) =>
                              rows.map((r, j) =>
                                j === i
                                  ? { ...r, subcategory: e.target.value }
                                  : r,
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
                          <option value={TAX_SUBCATEGORY}>
                            {TAX_SUBCATEGORY}
                          </option>
                        </select>
                      )}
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
                      className="px-2 text-callout text-[var(--label-2)]"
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
                  className="text-callout text-[var(--accent)] underline underline-offset-4"
                >
                  ＋ 加一行明细
                </button>
              </div>
            )}

            {type !== "transfer" && (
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
                className={inputCls}
              />
            </div>
          </div>
        )}
      </div>

      {/* Fixed footer: the save button never scrolls away and stays
          above the keyboard (the sheet tracks the visual viewport). */}
      <div
        className="shrink-0 px-4 pb-4 pt-2"
        style={{ borderTop: "0.5px solid var(--separator)" }}
      >
        <ErrorNote message={error} />
        <div className="mt-2 flex gap-2">
          <button
            type="submit"
            disabled={add.isPending}
            className="min-h-11 press-scale flex-1 rounded-full bg-[var(--accent)] px-4 py-3 text-body font-semibold text-[var(--on-accent)] disabled:opacity-50"
          >
            {add.isPending ? "保存中…" : "保存"}
          </button>
          <button
            type="button"
            onClick={onDone}
            className="min-h-11 press-scale rounded-full bg-[var(--surface-2)] px-5 py-3 text-body font-semibold text-[var(--label)]"
          >
            取消
          </button>
        </div>
      </div>
    </form>
  );
}
