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
import { SpotlightSearch, TxDetailSheet } from "./Spotlight";
import type { Tx } from "./ui";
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
  const [searchOpen, setSearchOpen] = useState(false);
  const [detailTx, setDetailTx] = useState<Tx | null>(null);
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

  function openFlowCategory(category: string) {
    setFlowPreset({ date: null, category, subcategory: "", query: "" });
    setTab("flow");
    requestAnimationFrame(() => window.scrollTo(0, 0));
  }

  return (
    <div className="min-h-dvh bg-[var(--bg)] text-[var(--label)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />

      {/* Bottom padding clears the 52px floating tab bar plus its
          bottom offset, so the last row scrolls fully into view
          above the bar. --twsa-safe-area-inset-bottom is
          env(safe-area-inset-bottom) with the platform shim. */}
      <main className="mx-auto w-full max-w-xl px-4 pb-[calc(96px+var(--twsa-safe-area-inset-bottom,0px))] pt-4">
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
            onOpenFlowCategory={openFlowCategory}
          />
        )}
        {tab === "networth" && <NetWorthTab key={tabNonce} />}
          </>
        )}
      </main>

      {/* Bottom fade mask: transparent at the top to the page
          background at the screen bottom, so content scrolling under
          the floating bar is cleanly hidden instead of peeking out
          half-readable around the pill. */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 bottom-0 z-10 h-[calc(96px+var(--twsa-safe-area-inset-bottom,0px))]"
        style={{
          background:
            "linear-gradient(to bottom, transparent 0%, var(--bg) 58%)",
        }}
      />

      {/* Floating glass tab bar + separate search button. Fixed just
          above the iOS home-indicator area — bottom is
          max(12px, env(safe-area-inset-bottom)), never a hard-coded
          host-bar height — and stretched to the same 16px side
          insets as the content cards. No ancestor carries a
          transform/filter/perspective, so fixed stays viewport-fixed.
          The nav takes taps across its whole strip: nesting
          pointer-events-auto glass buttons inside a
          pointer-events-none shell breaks hit-testing on iOS
          WebKit (the search button went dead on device while the
          tab pill, a div wrapping buttons, still worked). */}
      <nav
        aria-label="主导航"
        className="fixed inset-x-0 z-20"
        style={{
          bottom: "max(12px, var(--twsa-safe-area-inset-bottom, 0px))",
        }}
      >
        <div className="mx-auto flex w-full max-w-xl items-stretch gap-3 px-4">
          <div
            role="tablist"
            aria-label="账本页面"
            className="glass flex h-[52px] flex-1 rounded-full p-1"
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
                  className="press-scale relative flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center rounded-full px-0.5 py-0.5"
                  style={{
                    color: selected
                      ? "var(--tab-selected-text)"
                      : "var(--label-2)",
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
                      size={21}
                      strokeWidth={2}
                      fill={selected ? "currentColor" : "none"}
                      fillOpacity={selected ? 0.22 : 0}
                      aria-hidden
                    />
                    {id === "inbox" && pendingCount > 0 && (
                      <span
                        aria-hidden
                        className="tnum absolute -right-2 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-micro font-bold text-[var(--on-accent)]"
                        style={{ background: "var(--danger)" }}
                      >
                        {pendingCount}
                      </span>
                    )}
                  </span>
                  <span className="relative whitespace-nowrap text-caption font-semibold leading-tight">
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            aria-label="搜索流水"
            onClick={() => setSearchOpen(true)}
            className="glass press-scale flex h-[52px] min-h-11 w-[52px] shrink-0 items-center justify-center self-center rounded-full text-[var(--label)]"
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

      {/* Spotlight search floats over whatever tab is current; picking
          a result closes it and opens that transaction's detail. */}
      <SpotlightSearch
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelect={(tx) => {
          setSearchOpen(false);
          setDetailTx(tx);
        }}
      />
      {detailTx && (
        <TxDetailSheet tx={detailTx} onClose={() => setDetailTx(null)} />
      )}
    </div>
  );
}
