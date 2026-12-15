import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { formatLocalMonth, type LedgerDb } from "../data";
import { openExpoLedgerDb } from "../data/expo-db";
import type { FlowItem } from "./useLedgerData";
import { TransactionModal } from "../components/TransactionModal";
import { SettingsModal } from "../components/SettingsModal";
import { initializeOwnedLedger } from "../utils/ledgerLifecycle";
import { useTheme } from "../theme";

interface LedgerContextValue {
  ledger: LedgerDb | null;
  currentMonth: string;
  setCurrentMonth: (month: string) => void;
  smokeTestPassed: boolean;
  rootResetEpoch: number;
  triggerRootReset: () => void;
  openAddModal: (editing?: FlowItem | null) => void;
  openSettingsModal: () => void;
}

const LedgerContext = createContext<LedgerContextValue | null>(null);

export function useLedgerContext(): LedgerContextValue {
  const ctx = useContext(LedgerContext);
  if (!ctx) {
    throw new Error("useLedgerContext must be used inside LedgerProvider");
  }
  return ctx;
}

export function LedgerProvider({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const [queryClient] = useState(() => new QueryClient());
  const [ledger, setLedger] = useState<LedgerDb | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [smokeTestPassed, setSmokeTestPassed] = useState(false);
  const [currentMonth, setCurrentMonth] = useState(() =>
    formatLocalMonth(new Date()),
  );
  const [rootResetEpoch, setRootResetEpoch] = useState(0);
  const [txModalVisible, setTxModalVisible] = useState(false);
  const [editingTx, setEditingTx] = useState<FlowItem | null>(null);
  const [settingsVisible, setSettingsVisible] = useState(false);

  useEffect(() => {
    let active = true;
    let owned: LedgerDb | null = null;
    setInitError(null);

    try {
      const initialized = initializeOwnedLedger(() =>
        openExpoLedgerDb("jledger.db"),
      );
      if (!active) {
        try {
          initialized.close();
        } catch {}
        return;
      }
      owned = initialized;
      setLedger(initialized);
      setSmokeTestPassed(true);
    } catch (error) {
      if (active) {
        setInitError(
          error instanceof Error ? error.message : "本地数据库初始化失败",
        );
      }
    }

    return () => {
      active = false;
      setLedger(null);
      setSmokeTestPassed(false);
      if (owned) {
        try {
          owned.close();
        } catch {}
        owned = null;
      }
    };
  }, []);

  const openAddModal = (editing: FlowItem | null = null) => {
    setEditingTx(editing);
    setTxModalVisible(true);
  };

  const value: LedgerContextValue = {
    ledger,
    currentMonth,
    setCurrentMonth,
    smokeTestPassed,
    rootResetEpoch,
    triggerRootReset: () => setRootResetEpoch((n) => n + 1),
    openAddModal,
    openSettingsModal: () => setSettingsVisible(true),
  };

  if (initError) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        <Text style={[styles.errTitle, { color: theme.danger }]}>
          无法打开本地账本
        </Text>
        <Text style={[styles.errBody, { color: theme.textSecondary }]}>
          {initError}
        </Text>
      </View>
    );
  }

  if (!ledger) {
    return (
      <View style={[styles.center, { backgroundColor: theme.bg }]}>
        <ActivityIndicator size="large" color={theme.accent} />
        <Text style={[styles.loadingText, { color: theme.textSecondary }]}>
          正在打开本地账本…
        </Text>
      </View>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <LedgerContext.Provider value={value}>
        {children}
        <TransactionModal
          visible={txModalVisible}
          editing={editingTx}
          onClose={() => {
            setTxModalVisible(false);
            setEditingTx(null);
          }}
        />
        <SettingsModal
          visible={settingsVisible}
          onClose={() => setSettingsVisible(false)}
        />
      </LedgerContext.Provider>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
    gap: 12,
  },
  loadingText: { fontSize: 14 },
  errTitle: { fontSize: 18, fontWeight: "700" },
  errBody: { fontSize: 14, textAlign: "center" },
});
