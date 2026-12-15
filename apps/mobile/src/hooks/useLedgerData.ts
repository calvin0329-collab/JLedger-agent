import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import {
  addAccount,
  addTransaction,
  calibrateAccount,
  createCategory,
  createSubcategory,
  deleteAccount,
  deleteCategory,
  deleteSubcategory,
  deleteTransaction,
  getMonthOverview,
  getNetWorth,
  getNetWorthHistory,
  listCategories,
  listFlow,
  recordNetWorthSnapshot,
  renameCategory,
  setCategoryBudget,
  setMonthlyBudget,
  updateTransaction,
  type LedgerDb,
} from "../data";
import {
  executeConfirmedReplaceImport,
  type ImportPreview,
} from "../utils/importGuard";

export const LEDGER_QUERY_KEYS = {
  overview: ["overview"] as const,
  flow: ["flow"] as const,
  netWorth: ["netWorth"] as const,
  netWorthHistory: ["netWorthHistory"] as const,
  categories: ["categories"] as const,
};

export async function invalidateAllLedgerQueries(queryClient: QueryClient) {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: LEDGER_QUERY_KEYS.overview }),
    queryClient.invalidateQueries({ queryKey: LEDGER_QUERY_KEYS.flow }),
    queryClient.invalidateQueries({ queryKey: LEDGER_QUERY_KEYS.netWorth }),
    queryClient.invalidateQueries({
      queryKey: LEDGER_QUERY_KEYS.netWorthHistory,
    }),
    queryClient.invalidateQueries({ queryKey: LEDGER_QUERY_KEYS.categories }),
  ]);
}

export type FlowFilters = Parameters<typeof listFlow>[1];
export type FlowItem = ReturnType<typeof listFlow>["items"][number];
export type MonthOverviewData = ReturnType<typeof getMonthOverview>;
export type NetWorthData = ReturnType<typeof getNetWorth>;
export type CategoryItem = ReturnType<typeof listCategories>["categories"][number];

export function useMonthOverview(ledger: LedgerDb | null, month: string) {
  return useQuery({
    queryKey: [...LEDGER_QUERY_KEYS.overview, month],
    enabled: ledger !== null,
    queryFn: () => getMonthOverview(ledger!, { month }),
  });
}

export function useFlow(ledger: LedgerDb | null, filters: FlowFilters) {
  return useQuery({
    queryKey: [...LEDGER_QUERY_KEYS.flow, filters],
    enabled: ledger !== null,
    queryFn: () => listFlow(ledger!, filters),
  });
}

export function useNetWorth(ledger: LedgerDb | null) {
  return useQuery({
    queryKey: LEDGER_QUERY_KEYS.netWorth,
    enabled: ledger !== null,
    queryFn: () => getNetWorth(ledger!),
  });
}

export function useNetWorthHistory(ledger: LedgerDb | null) {
  return useQuery({
    queryKey: LEDGER_QUERY_KEYS.netWorthHistory,
    enabled: ledger !== null,
    queryFn: () => getNetWorthHistory(ledger!),
  });
}

export function useCategories(ledger: LedgerDb | null) {
  return useQuery({
    queryKey: LEDGER_QUERY_KEYS.categories,
    enabled: ledger !== null,
    queryFn: () => listCategories(ledger!),
  });
}

export function useLedgerMutations(ledger: LedgerDb | null) {
  const queryClient = useQueryClient();

  const requireLedger = () => {
    if (!ledger) throw new Error("本地账本尚未就绪");
    return ledger;
  };

  const sync = () => invalidateAllLedgerQueries(queryClient);

  return {
    addTx: useMutation({
      mutationFn: async (input: Parameters<typeof addTransaction>[1]) =>
        addTransaction(requireLedger(), input),
      onSuccess: sync,
    }),
    updateTx: useMutation({
      mutationFn: async (input: Parameters<typeof updateTransaction>[1]) =>
        updateTransaction(requireLedger(), input),
      onSuccess: sync,
    }),
    deleteTx: useMutation({
      mutationFn: async (input: Parameters<typeof deleteTransaction>[1]) =>
        deleteTransaction(requireLedger(), input),
      onSuccess: sync,
    }),
    setMonthlyBudget: useMutation({
      mutationFn: async (input: Parameters<typeof setMonthlyBudget>[1]) =>
        setMonthlyBudget(requireLedger(), input),
      onSuccess: sync,
    }),
    setCategoryBudget: useMutation({
      mutationFn: async (input: Parameters<typeof setCategoryBudget>[1]) =>
        setCategoryBudget(requireLedger(), input),
      onSuccess: sync,
    }),
    addAccount: useMutation({
      mutationFn: async (input: Parameters<typeof addAccount>[1]) =>
        addAccount(requireLedger(), input),
      onSuccess: sync,
    }),
    calibrateAccount: useMutation({
      mutationFn: async (input: Parameters<typeof calibrateAccount>[1]) =>
        calibrateAccount(requireLedger(), input),
      onSuccess: sync,
    }),
    deleteAccount: useMutation({
      mutationFn: async (input: Parameters<typeof deleteAccount>[1]) =>
        deleteAccount(requireLedger(), input),
      onSuccess: sync,
    }),
    recordSnapshot: useMutation({
      mutationFn: async () => recordNetWorthSnapshot(requireLedger()),
      onSuccess: sync,
    }),
    createCategory: useMutation({
      mutationFn: async (input: Parameters<typeof createCategory>[1]) =>
        createCategory(requireLedger(), input),
      onSuccess: sync,
    }),
    renameCategory: useMutation({
      mutationFn: async (input: Parameters<typeof renameCategory>[1]) =>
        renameCategory(requireLedger(), input),
      onSuccess: sync,
    }),
    deleteCategory: useMutation({
      mutationFn: async (input: Parameters<typeof deleteCategory>[1]) =>
        deleteCategory(requireLedger(), input),
      onSuccess: sync,
    }),
    createSubcategory: useMutation({
      mutationFn: async (input: Parameters<typeof createSubcategory>[1]) =>
        createSubcategory(requireLedger(), input),
      onSuccess: sync,
    }),
    deleteSubcategory: useMutation({
      mutationFn: async (input: Parameters<typeof deleteSubcategory>[1]) =>
        deleteSubcategory(requireLedger(), input),
      onSuccess: sync,
    }),
    confirmReplaceImport: useMutation({
      mutationFn: async ({
        preview,
        confirmed,
      }: {
        preview: ImportPreview;
        confirmed: boolean;
      }) => executeConfirmedReplaceImport(requireLedger(), preview, confirmed),
      onSuccess: sync,
    }),
  };
}
