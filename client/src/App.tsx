import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Inbox as InboxIcon,
  List,
  Search,
  Target,
  Wallet,
} from "lucide-react";
import {
  SafeAreaTopScrim,
  setFailureNoticeText,
} from "@hatch/space-sdk/client";
import { api } from "./api";
import { TaxonomyProvider } from "./taxonomy";
import { OverviewTab } from "./Overview";
import { CategoryDrill } from "./CategoryDrill";
import { CategoryManager } from "./CategoryManager";
import { InboxTab } from "./Inbox";
import { FlowTab, type FlowPreset } from "./Flow";
import { BudgetTab } from "./Budget";
import { NetWorthTab } from "./NetWorth";
import { TxForm } from "./TxForm";
import { BottomSheet } from "./ui";
import { currentMonth } from "./lib";

setFailureNoticeText(() => "操作没成功，请检查网络后重试。");

type Tab = "overview" | "inbox" | "flow" | "budget" | "networth";

const TABS: { id: Tab; label: string; Icon: typeof Activity }[] = [
  { id: "overview", label: "总览", Icon: Activity },
  { id: "inbox", label: "收件箱", Icon: InboxIcon },
  { id: "flow", label: "流水", Icon: List },
  { id: "budget", label: "预算", Icon: Target },
  { id: "networth", label: "净值", Icon: Wallet },
];

type SubPage =
  | { kind: "drill"; category: string }
  | { kind: "manage" }
  | null;

/** Secondary pages live in the URL hash so iOS edge-swipe and the
 * Android back button return to the previous level instead of
 * leaving the ledger. Tab taps still reset to the tab's root page. */
function subPageFromHash(): SubPage {
  const hash = window.location.hash;
  if (hash === "#/categories") return { kind: "manage" };
  const match = hash.match(/^#\/category\/(.+)$/);
  if (match?.[1]) {
    try {
      return { kind: "drill", category: decodeURIComponent(match[1]) };
    } catch {
      return null;
    }
  }
  return null;
}

function hashForSubPage(page: SubPage): string {
  if (!page) return "";
  if (page.kind === "manage") return "#/categories";
  return `#/category/${encodeURIComponent(page.category)}`;
}

export function App() {
  return (
    <TaxonomyProvider>
      <AppShell />
    </TaxonomyProvider>
  );
}

function AppShell() {
  const [tab, setTab] = useState<Tab>("overview");
  const [month, setMonth] = useState(currentMonth());
  const [formOpen, setFormOpen] = useState(false);
  const [drillCategory, setDrillCategory] = useState<string | null>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [flowPreset, setFlowPreset] = useState<FlowPreset | null>(null);
  const [searchNonce, setSearchNonce] = useState(0);
  // Bumped on every tab-bar tap: remounting the tab's root clears any
  // sub-page state (drill-down, filters, expanded cards) so a tap on a
  // tab always lands on that tab's home, even when it's already active.
  const [tabNonce, setTabNonce] = useState(0);

  const netWorth = useQuery({
    queryKey: ["netWorth"],
    queryFn: () => api.getNetWorth({}),
  });
  const accounts = netWorth.data?.accounts ?? [];
  const pending = useQuery({
    queryKey: ["pending"],
    queryFn: () => api.listPending({}),
  });
  const pendingCount = pending.data?.items.length ?? 0;

  function applySubPage(page: SubPage) {
    if (page?.kind === "drill") {
      setTab("overview");
      setDrillCategory(page.category);
      setManageOpen(false);
    } else if (page?.kind === "manage") {
      setTab("budget");
      setManageOpen(true);
      setDrillCategory(null);
    } else {
      setDrillCategory(null);
      setManageOpen(false);
    }
  }

  function openSubPage(page: Exclude<SubPage, null>) {
    window.history.pushState(
      { ledgerSubPage: true },
      "",
      hashForSubPage(page),
    );
    applySubPage(page);
    requestAnimationFrame(() => window.scrollTo(0, 0));
  }

  function closeSubPage() {
    // Entries we pushed carry our marker; back then lands on the
    // previous level. A deep-linked subpage has no marker — closing
    // it just clears the hash in place instead of leaving the app.
    if ((window.history.state as { ledgerSubPage?: boolean } | null)?.ledgerSubPage) {
      window.history.back();
    } else {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      applySubPage(null);
    }
  }

  // Browser back / iOS edge-swipe drive the subpage from the hash;
  // the initial hash (deep link) is applied on first mount.
  useEffect(() => {
    applySubPage(subPageFromHash());
    const onPopState = () => {
      applySubPage(subPageFromHash());
      requestAnimationFrame(() => window.scrollTo(0, 0));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function goTab(next: Tab) {
    // A plain tab tap must clear any earlier search intent, or the
    // remounted flow page would reopen the search field on its own.
    setSearchNonce(0);
    // Leaving a subpage via the tab bar pushes a root entry, so the
    // browser back button still returns to that subpage.
    if (drillCategory !== null || manageOpen) {
      window.history.pushState(
        { ledgerSubPage: true },
        "",
        window.location.pathname + window.location.search,
      );
    }
    setTab(next);
    setManageOpen(false);
    setDrillCategory(null);
    setFlowPreset(null);
    setTabNonce((n) => n + 1);
    requestAnimationFrame(() => window.scrollTo(0, 0));
  }

  function openFlowDay(date: string) {
    setFlowPreset({ date, category: "", subcategory: "", query: "" });
    setTab("flow");
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />

      <main className="mx-auto w-full max-w-xl px-4 pb-[calc(10.5rem+env(safe-area-inset-bottom))] pt-4">
        {manageOpen ? (
          <CategoryManager onBack={closeSubPage} />
        ) : (
          <>
        {tab === "overview" &&
          (drillCategory ? (
            <CategoryDrill
              key={`${month}-${drillCategory}`}
              month={month}
              category={drillCategory}
              onBack={closeSubPage}
            />
          ) : (
            <OverviewTab
              key={`${month}-${tabNonce}`}
              month={month}
              onMonthChange={setMonth}
              onAdd={() => setFormOpen(true)}
              onOpenCategory={(category) => openSubPage({ kind: "drill", category })}
              onOpenInbox={() => goTab("inbox")}
              onOpenBudget={() => goTab("budget")}
              onOpenFlowDay={openFlowDay}
            />
          ))}
        {tab === "inbox" && <InboxTab key={tabNonce} />}
        {tab === "flow" && (
          <FlowTab
            key={`${month}-${tabNonce}`}
            month={month}
            accounts={accounts}
            preset={flowPreset}
            focusNonce={searchNonce}
            onAdd={() => setFormOpen(true)}
            onMonthChange={setMonth}
          />
        )}
        {tab === "budget" && (
          <BudgetTab
            key={`${month}-${tabNonce}`}
            month={month}
            onMonthChange={setMonth}
            onManage={() => openSubPage({ kind: "manage" })}
          />
        )}
        {tab === "networth" && <NetWorthTab key={tabNonce} />}
          </>
        )}
      </main>

      {/* bottom fade so content scrolls under the glass tab bar */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 bottom-0 z-10 h-[76px]"
        style={{
          background:
            "linear-gradient(to top, color-mix(in srgb, var(--bg) 80%, transparent) 0%, transparent 100%)",
        }}
      />

      {/* floating glass tab bar + separate search button (spec §1/§2) */}
      <nav
        aria-label="主导航"
        className="fixed inset-x-0 bottom-0 z-20 pb-[max(1.375rem,env(safe-area-inset-bottom))]"
      >
        <div className="mx-auto flex w-full max-w-xl items-end justify-center gap-1.5 px-3 sm:gap-2 sm:px-4">
          <div
            role="tablist"
            aria-label="账本页面"
            className="glass flex rounded-full p-1.5"
          >
            {TABS.map(({ id, label, Icon }) => {
              const selected = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-label={id === "inbox" && pendingCount > 0 ? `收件箱，${pendingCount} 笔待核实` : label}
                  onClick={() => goTab(id)}
                  className="press-scale relative flex min-w-[46px] flex-col items-center rounded-full px-1.5 py-1.5 sm:min-w-[52px] sm:px-2.5"
                  style={{
                    color: selected
                      ? "var(--tab-selected-text)"
                      : "var(--dim)",
                  }}
                >
                  {selected && (
                    <span
                      aria-hidden
                      className="absolute inset-0 rounded-full"
                      style={{ background: "var(--tab-selected-bg)" }}
                    />
                  )}
                  <span className="relative">
                    <Icon
                      size={23}
                      strokeWidth={2}
                      fill={selected ? "currentColor" : "none"}
                      fillOpacity={selected ? 0.22 : 0}
                      aria-hidden
                    />
                    {id === "inbox" && pendingCount > 0 && (
                      <span
                        aria-hidden
                        className="tnum absolute -right-2.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-[11px] font-bold text-white"
                        style={{ background: "var(--expense)" }}
                      >
                        {pendingCount}
                      </span>
                    )}
                  </span>
                  <span className="relative mt-0.5 text-[10px] font-semibold">
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            aria-label="搜索流水"
            onClick={() => {
              // Already on 流水: just expand/focus search, keep filters.
              if (tab !== "flow") goTab("flow");
              setSearchNonce((n) => n + 1);
            }}
            className="glass press-scale flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-[var(--text)] sm:h-14 sm:w-14"
          >
            <Search size={24} aria-hidden />
          </button>
        </div>
      </nav>

      {/* add-transaction sheet: a real modal dialog (Esc / overlay /
          drag-down close, background scroll locked) */}
      {formOpen && (
        <BottomSheet label="记一笔" onClose={() => setFormOpen(false)}>
          <TxForm accounts={accounts} onDone={() => setFormOpen(false)} />
        </BottomSheet>
      )}
    </div>
  );
}
