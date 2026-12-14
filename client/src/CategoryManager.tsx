// 分类管理：the taxonomy is data now, so the user can grow and prune
// it — create / rename (display name) / merge / delete categories and
// subcategories, with historical transactions migrating automatically
// on merge and delete. Base categories can be renamed but never
// deleted or merged away. The bottom section is 它记住了什么：every
// learned classification rule, deletable one by one.

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronLeft, Trash2 } from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { useTaxonomy, type CategoryInfo } from "./taxonomy";
import { CategoryIcon, ErrorNote } from "./ui";

const FIELDS = actionFields<typeof Actions>();

type Rule = ApiResponse<typeof api, "listMyRules">["rules"][number];

const TYPE_TITLES: Record<string, string> = {
  expense: "支出大类",
  income: "收入大类",
  transfer: "转账",
};

const RULE_KIND_LABELS: Record<Rule["kind"], string> = {
  merchant: "商户",
  keyword: "关键词",
  item: "物品",
};

function SubRow({
  category,
  name,
  siblings,
  onError,
}: {
  category: string;
  name: string;
  siblings: string[];
  onError: (msg: string) => void;
}) {
  const queryClient = useQueryClient();
  const refresh = () => void queryClient.invalidateQueries();
  const [renaming, setRenaming] = useState(false);
  const [newName, setNewName] = useState(name);
  const [mergeTo, setMergeTo] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const opts = {
    onSuccess: refresh,
    onError: (e: Error) => onError(e.message || "操作失败"),
  };
  const rename = useMutation({
    mutationFn: async () =>
      await api.renameSubcategory({ category, from: name, to: newName.trim() }),
    ...opts,
    onSuccess: () => {
      refresh();
      setRenaming(false);
    },
  });
  const merge = useMutation({
    mutationFn: async () =>
      await api.mergeSubcategories({ category, from: name, to: mergeTo }),
    ...opts,
  });
  const remove = useMutation({
    mutationFn: async () =>
      await api.deleteSubcategory({ category, name }),
    ...opts,
  });
  const busy = rename.isPending || merge.isPending || remove.isPending;
  const others = siblings.filter((s) => s !== name);

  return (
    <li className="py-2">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate text-[15px] text-[var(--text)]">
          {name}
        </span>
        {!renaming && (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setNewName(name);
                setRenaming(true);
              }}
              className="shrink-0 rounded-full px-3 py-1 text-sm text-[var(--dim)] disabled:opacity-50"
              style={{ background: "var(--surface-alt)" }}
            >
              改名
            </button>
            {confirmingDelete ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => remove.mutate()}
                  aria-label={`确认删除小类 ${name}`}
                  className="shrink-0 rounded-full px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
                  style={{ background: "var(--expense)" }}
                >
                  删除？历史明细变未细分
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(false)}
                  className="shrink-0 px-1 text-sm text-[var(--dim)]"
                >
                  取消
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmingDelete(true)}
                aria-label={`删除小类 ${name}`}
                className="shrink-0 rounded-full px-3 py-1 text-sm text-[var(--dim)] disabled:opacity-50"
                style={{ background: "var(--surface-alt)" }}
              >
                删除
              </button>
            )}
          </>
        )}
      </div>
      {renaming && (
        <div className="mt-2 flex items-center gap-2">
          <input
            aria-label={`小类 ${name} 的新名字`}
            value={newName}
            {...FIELDS.renameSubcategory.to}
            onChange={(e) => setNewName(e.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[15px] text-[var(--text)]"
          />
          <button
            type="button"
            disabled={busy || !newName.trim() || newName.trim() === name}
            onClick={() => rename.mutate()}
            className="shrink-0 rounded-full bg-[var(--accent)] px-3 py-1.5 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-50"
          >
            保存
          </button>
          <button
            type="button"
            onClick={() => setRenaming(false)}
            className="shrink-0 px-1 text-sm text-[var(--dim)]"
          >
            取消
          </button>
        </div>
      )}
      {!renaming && others.length > 0 && (
        <div className="mt-1.5 flex items-center gap-2">
          <span className="relative inline-flex shrink-0">
            <select
              aria-label={`把小类 ${name} 合并到`}
              value={mergeTo}
              onChange={(e) => setMergeTo(e.target.value)}
              className="cursor-pointer appearance-none rounded-full bg-[var(--surface-alt)] py-1 pl-3 pr-7 text-sm text-[var(--text)]"
            >
              <option value="">合并到…</option>
              {others.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <ChevronDown
              size={14}
              aria-hidden
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--dim)]"
            />
          </span>
          <button
            type="button"
            disabled={busy || !mergeTo}
            onClick={() => merge.mutate()}
            className="shrink-0 rounded-full px-3 py-1 text-sm font-medium text-[var(--accent)] disabled:opacity-40"
            style={{ background: "var(--accent-soft)" }}
          >
            合并
          </button>
        </div>
      )}
    </li>
  );
}

function CategoryBlock({
  info,
  allCategories,
  onError,
}: {
  info: CategoryInfo;
  allCategories: CategoryInfo[];
  onError: (msg: string) => void;
}) {
  const queryClient = useQueryClient();
  const refresh = () => void queryClient.invalidateQueries();
  const [renaming, setRenaming] = useState(false);
  const [displayName, setDisplayName] = useState(info.displayName);
  const [mergeTo, setMergeTo] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [newSub, setNewSub] = useState("");

  const opts = {
    onSuccess: refresh,
    onError: (e: Error) => onError(e.message || "操作失败"),
  };
  const rename = useMutation({
    mutationFn: async () =>
      await api.renameCategory({
        category: info.name,
        displayName: displayName.trim(),
      }),
    ...opts,
    onSuccess: () => {
      refresh();
      setRenaming(false);
    },
  });
  const merge = useMutation({
    mutationFn: async () =>
      await api.mergeCategories({ from: info.name, to: mergeTo }),
    ...opts,
  });
  const remove = useMutation({
    mutationFn: async () => await api.deleteCategory({ category: info.name }),
    ...opts,
  });
  const addSub = useMutation({
    mutationFn: async () =>
      await api.createSubcategory({ category: info.name, name: newSub.trim() }),
    ...opts,
    onSuccess: () => {
      refresh();
      setNewSub("");
    },
  });
  const busy =
    rename.isPending || merge.isPending || remove.isPending || addSub.isPending;
  const mergeTargets = allCategories.filter(
    (c) => c.type === info.type && c.name !== info.name,
  );

  return (
    <section aria-label={`分类 ${info.displayName}`} className="card p-4">
      <div className="flex items-center gap-3">
        <CategoryIcon category={info.name} size={40} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] font-semibold text-[var(--text)]">
            {info.displayName}
          </p>
          <p className="text-[13px] text-[var(--dim)]">
            {info.name !== info.displayName && <>{info.name}</>}
            {info.isSystem && (
              <>
                {info.name !== info.displayName && " · "}基础分类
              </>
            )}
          </p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {!renaming ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setDisplayName(info.displayName);
              setRenaming(true);
            }}
            className="rounded-full px-3.5 py-1.5 text-sm text-[var(--text)] disabled:opacity-50"
            style={{ background: "var(--surface-alt)" }}
          >
            改显示名
          </button>
        ) : (
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <input
              aria-label={`${info.displayName} 的新显示名`}
              value={displayName}
              {...FIELDS.renameCategory.displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[15px] text-[var(--text)]"
            />
            <button
              type="button"
              disabled={busy || !displayName.trim()}
              onClick={() => rename.mutate()}
              className="shrink-0 rounded-full bg-[var(--accent)] px-3 py-1.5 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-50"
            >
              保存
            </button>
            <button
              type="button"
              onClick={() => setRenaming(false)}
              className="shrink-0 px-1 text-sm text-[var(--dim)]"
            >
              取消
            </button>
          </span>
        )}
        {!info.isSystem && mergeTargets.length > 0 && (
          <>
            <span className="relative inline-flex">
              <select
                aria-label={`把 ${info.displayName} 合并到`}
                value={mergeTo}
                onChange={(e) => setMergeTo(e.target.value)}
                className="cursor-pointer appearance-none rounded-full bg-[var(--surface-alt)] py-1.5 pl-3 pr-7 text-sm text-[var(--text)]"
              >
                <option value="">合并到…</option>
                {mergeTargets.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.displayName}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={14}
                aria-hidden
                className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--dim)]"
              />
            </span>
            <button
              type="button"
              disabled={busy || !mergeTo}
              onClick={() => merge.mutate()}
              className="rounded-full px-3.5 py-1.5 text-sm font-medium text-[var(--accent)] disabled:opacity-40"
              style={{ background: "var(--accent-soft)" }}
            >
              合并
            </button>
          </>
        )}
        {!info.isSystem &&
          (confirmingDelete ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => remove.mutate()}
                aria-label={`确认删除分类 ${info.displayName}`}
                className="rounded-full px-3.5 py-1.5 text-sm font-medium text-white disabled:opacity-50"
                style={{ background: "var(--expense)" }}
              >
                删除？历史交易移到未分类
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                className="px-1 text-sm text-[var(--dim)]"
              >
                取消
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmingDelete(true)}
              className="rounded-full px-3.5 py-1.5 text-sm text-[var(--dim)] disabled:opacity-50"
              style={{ background: "var(--surface-alt)" }}
            >
              删除
            </button>
          ))}
      </div>

      <ul className="ios-list ios-list-plain mt-2">
        {info.subcategories.map((s) => (
          <SubRow
            key={s}
            category={info.name}
            name={s}
            siblings={info.subcategories}
            onError={onError}
          />
        ))}
      </ul>
      <div className="mt-2 flex items-center gap-2">
        <input
          aria-label={`在 ${info.displayName} 下新建小类`}
          value={newSub}
          {...FIELDS.createSubcategory.name}
          onChange={(e) => setNewSub(e.target.value)}
          placeholder="新小类名"
          className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-[15px] text-[var(--text)]"
        />
        <button
          type="button"
          disabled={busy || !newSub.trim()}
          onClick={() => addSub.mutate()}
          className="shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium text-[var(--accent)] disabled:opacity-40"
          style={{ background: "var(--accent-soft)" }}
        >
          加小类
        </button>
      </div>
    </section>
  );
}

export function CategoryManager({ onBack }: { onBack: () => void }) {
  const queryClient = useQueryClient();
  const { categories } = useTaxonomy();
  const [error, setError] = useState<string | null>(null);
  const [newCategory, setNewCategory] = useState("");
  const [newType, setNewType] = useState<"expense" | "income">("expense");

  const rules = useQuery({
    queryKey: ["myRules"],
    queryFn: () => api.listMyRules({}),
  });
  const create = useMutation({
    mutationFn: async () =>
      await api.createCategory({ name: newCategory.trim(), type: newType }),
    onSuccess: () => {
      void queryClient.invalidateQueries();
      setNewCategory("");
      setError(null);
    },
    onError: (e) => setError(e instanceof Error ? e.message : "新建失败"),
  });
  const deleteRule = useMutation({
    mutationFn: async (id: number) => await api.deleteMyRule({ id }),
    onSuccess: () => void queryClient.invalidateQueries(),
    onError: (e) => setError(e instanceof Error ? e.message : "删除规则失败"),
  });

  const onError = (msg: string) => setError(msg);
  const groups = (["expense", "income", "transfer"] as const)
    .map((type) => ({
      type,
      items: categories.filter((c) => c.type === type),
    }))
    .filter((g) => g.items.length > 0);

  return (
    <div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          aria-label="返回"
          onClick={onBack}
          className="glass press-scale flex h-11 w-11 items-center justify-center rounded-full text-[var(--text)]"
        >
          <ChevronLeft size={22} aria-hidden />
        </button>
        <p className="text-[17px] text-[var(--dim)]">预算 · 分类</p>
      </div>

      <h1 className="mt-4 text-[34px] font-bold leading-tight text-[var(--text)]">
        分类管理
      </h1>
      <p className="mt-1 text-sm leading-snug text-[var(--dim)]">
        合并、删除、改名都会把历史交易一起迁移，统计随之重算；基础分类不能删除或合并掉，只能改显示名。
      </p>
      <ErrorNote message={error} />

      <section aria-label="新建大类" className="card mt-4 p-4">
        <p className="text-[15px] font-medium text-[var(--text)]">新建大类</p>
        <div className="mt-2 flex items-center gap-2">
          <input
            aria-label="新大类名称"
            value={newCategory}
            {...FIELDS.createCategory.name}
            onChange={(e) => setNewCategory(e.target.value)}
            placeholder="比如 宠物、装修"
            className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-[15px] text-[var(--text)]"
          />
          <span className="relative inline-flex shrink-0">
            <select
              aria-label="新大类类型"
              value={newType}
              onChange={(e) => setNewType(e.target.value as "expense" | "income")}
              className="cursor-pointer appearance-none rounded-full bg-[var(--surface-alt)] py-2 pl-3 pr-7 text-sm text-[var(--text)]"
            >
              <option value="expense">支出</option>
              <option value="income">收入</option>
            </select>
            <ChevronDown
              size={14}
              aria-hidden
              className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--dim)]"
            />
          </span>
          <button
            type="button"
            disabled={create.isPending || !newCategory.trim()}
            onClick={() => create.mutate()}
            className="shrink-0 rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-50"
          >
            新建
          </button>
        </div>
        <p className="mt-2 text-[13px] text-[var(--dim)]">
          账本自己也会在收件箱里提议新分类，你放行就建好；这里是手动入口。
        </p>
      </section>

      {groups.map((g) => (
        <div key={g.type} className="mt-6">
          <h2 className="px-1 text-xl font-bold text-[var(--text)]">
            {TYPE_TITLES[g.type]}
          </h2>
          <div className="mt-3 space-y-3">
            {g.items.map((info) => (
              <CategoryBlock
                key={info.name}
                info={info}
                allCategories={categories}
                onError={onError}
              />
            ))}
          </div>
        </div>
      ))}

      <h2 className="mt-8 px-1 text-xl font-bold text-[var(--text)]">
        它记住了什么
      </h2>
      <p className="mt-1 px-1 text-[13px] leading-snug text-[var(--dim)]">
        你纠正过、放行过的分类都会记成规则，下次同商户、同物品自动套用（你的规则优先于通用规则）。删掉某条，它就不再按这条分。
      </p>
      <section aria-label="我的分类规则" className="card mt-3 overflow-hidden">
        {rules.isPending && <div className="skeleton m-4 h-20" />}
        {rules.data && rules.data.rules.length === 0 && (
          <p className="px-4 py-6 text-sm text-[var(--dim)]">
            还没有记住任何规则。在收件箱里改一次分类，或者放行一笔，它就开始记了。
          </p>
        )}
        {rules.data && rules.data.rules.length > 0 && (
          <ul className="ios-list ios-list-plain">
            {rules.data.rules.map((r) => (
              <li key={r.id} className="flex items-center gap-3 px-4 py-3">
                <span
                  className="shrink-0 rounded-full px-2.5 py-1 text-xs font-medium"
                  style={{
                    background: "var(--surface-alt)",
                    color: "var(--text)",
                  }}
                >
                  {RULE_KIND_LABELS[r.kind]}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] text-[var(--text)]">
                    「{r.pattern}」→ {r.category}
                    {r.subcategory ? ` · ${r.subcategory}` : ""}
                  </span>
                  <span className="mt-0.5 block text-[13px] text-[var(--dim)]">
                    {r.source === "correction" ? "来自你的纠正" : "来自放行学习"}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={deleteRule.isPending}
                  onClick={() => deleteRule.mutate(r.id)}
                  aria-label={`删除规则 ${r.pattern}`}
                  className="press-scale shrink-0 rounded-full p-2 text-[var(--dim)] disabled:opacity-50"
                  style={{ background: "var(--surface-alt)" }}
                >
                  <Trash2 size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
