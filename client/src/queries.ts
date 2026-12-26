// Precise React Query invalidation: every mutation names exactly the
// query keys it affects instead of invalidating the whole client.
// Keys are prefixes — ["overview"] covers ["overview", month],
// ["flow"] covers every flow filter combination, and so on.

import type { QueryClient } from "@tanstack/react-query";

type Key = readonly string[];

function invalidate(queryClient: QueryClient, keys: readonly Key[]): void {
  for (const queryKey of keys) {
    void queryClient.invalidateQueries({ queryKey: [...queryKey] });
  }
}

/** A transaction was created / approved / rejected / edited / deleted:
 * inbox, posted list, overview, flow, merchant totals, category
 * drill-down and account balances can all move. Taxonomy and
 * proposals ride along because approving can create a proposed
 * category and consume its proposal. */
export function invalidateTx(queryClient: QueryClient): void {
  invalidate(queryClient, [
    ["pending"],
    ["recentConfirmed"],
    ["overview"],
    ["incomeTx"],
    ["flow"],
    ["merchantSummary"],
    ["categoryDetail"],
    ["spotlightSearch"],
    ["netWorth"],
    ["payables"],
    ["categories"],
    ["categoryProposals"],
  ]);
}

/** Manual entry goes straight to confirmed — the inbox is untouched. */
export function invalidateTxAdded(queryClient: QueryClient): void {
  invalidate(queryClient, [
    ["recentConfirmed"],
    ["overview"],
    ["incomeTx"],
    ["flow"],
    ["merchantSummary"],
    ["categoryDetail"],
    ["spotlightSearch"],
    ["netWorth"],
    ["payables"],
  ]);
}

/** Only a pending row's own fields changed (category / subcategory /
 * note / line-item subcategory). Confirmed statistics and balances
 * cannot move; the inbox, flow list, merchant pending counts,
 * overview pending markers and drill-down pending footer can. */
export function invalidatePendingEdit(queryClient: QueryClient): void {
  invalidate(queryClient, [
    ["pending"],
    ["flow"],
    ["merchantSummary"],
    ["overview"],
    ["categoryDetail"],
    ["spotlightSearch"],
  ]);
}

/** Budget limits only feed the overview-shaped data (budget page and
 * overview bars both read getMonthOverview). */
export function invalidateBudget(queryClient: QueryClient): void {
  invalidate(queryClient, [["overview"]]);
}

/** Account add / calibrate / delete: net-worth page, plus flow rows
 * that name the account. */
export function invalidateAccounts(queryClient: QueryClient): void {
  invalidate(queryClient, [["netWorth"], ["payables"], ["flow"]]);
}

/** Taxonomy changed (create / rename / merge / delete category or
 * subcategory, or a proposal was approved): every label and total
 * that groups by category can move, balances cannot. */
export function invalidateTaxonomy(queryClient: QueryClient): void {
  invalidate(queryClient, [
    ["categories"],
    ["pending"],
    ["recentConfirmed"],
    ["overview"],
    ["incomeTx"],
    ["flow"],
    ["merchantSummary"],
    ["categoryDetail"],
    ["categoryProposals"],
  ]);
}

export function invalidateProposals(queryClient: QueryClient): void {
  invalidate(queryClient, [["categoryProposals"]]);
}

export function invalidateRules(queryClient: QueryClient): void {
  invalidate(queryClient, [["myRules"]]);
}
