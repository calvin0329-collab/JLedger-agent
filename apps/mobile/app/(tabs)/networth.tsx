import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { QueryStateCard } from "../../src/components/QueryStateCard";
import {
  ACCOUNT_KINDS,
  ACCOUNT_KIND_LABELS,
  centsToDollarInput,
  fmtMoney,
  monthTitle,
  parseSignedDollarsToCents,
  type AccountKind,
} from "../../src/core";
import { useLedgerContext } from "../../src/hooks/LedgerProvider";
import {
  useLedgerMutations,
  useNetWorth,
  useNetWorthHistory,
} from "../../src/hooks/useLedgerData";
import { useTheme } from "../../src/theme";

export default function NetWorthScreen() {
  const theme = useTheme();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const { ledger, rootResetEpoch } = useLedgerContext();
  const netWorthQuery = useNetWorth(ledger);
  const historyQuery = useNetWorthHistory(ledger);
  const { addAccount, calibrateAccount, deleteAccount, recordSnapshot } =
    useLedgerMutations(ledger);

  const [showAddForm, setShowAddForm] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [kindInput, setKindInput] = useState<AccountKind>("cash");
  const [openingInput, setOpeningInput] = useState("0");
  const [calibratingId, setCalibratingId] = useState<number | null>(null);
  const [calibrateInput, setCalibrateInput] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setShowAddForm(false);
    setCalibratingId(null);
    setErrorMsg(null);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [rootResetEpoch]);

  const netWorth = netWorthQuery.data;
  const accounts = netWorth?.accounts ?? [];
  const snapshots = historyQuery.data?.snapshots ?? [];

  const isError = netWorthQuery.isError || historyQuery.isError;
  const queryError = netWorthQuery.error ?? historyQuery.error;
  const isLoading =
    (netWorthQuery.isPending && !netWorth) ||
    (historyQuery.isPending && !historyQuery.data);

  const handleAddAccount = async () => {
    setErrorMsg(null);
    const name = nameInput.trim();
    if (!name) {
      setErrorMsg("请输入账户名称。");
      return;
    }
    const opening = parseSignedDollarsToCents(openingInput || "0");
    if (opening === null) {
      setErrorMsg("请输入有效初始余额（最多两位小数）。");
      return;
    }
    try {
      await addAccount.mutateAsync({
        name,
        kind: kindInput,
        openingBalanceCents: opening,
      });
      setNameInput("");
      setOpeningInput("0");
      setShowAddForm(false);
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : "添加账户失败，请重试。",
      );
    }
  };

  const handleCalibrate = async (id: number) => {
    setErrorMsg(null);
    const parsed = parseSignedDollarsToCents(calibrateInput);
    if (parsed === null) {
      setErrorMsg("请输入当前实际余额。");
      return;
    }
    try {
      await calibrateAccount.mutateAsync({ id, balanceCents: parsed });
      setCalibratingId(null);
      setCalibrateInput("");
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : "校准余额失败，请重试。",
      );
    }
  };

  const handleRecordSnapshot = async () => {
    setErrorMsg(null);
    try {
      await recordSnapshot.mutateAsync();
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : "记录本月快照失败，请重试。",
      );
    }
  };

  const handleDeleteAccount = (id: number, name: string) => {
    Alert.alert(
      "归档账户",
      `确定归档「${name}」吗？历史流水仍会保留，净值中不再显示此账户。`,
      [
        { text: "取消", style: "cancel" },
        {
          text: "归档",
          style: "destructive",
          onPress: async () => {
            setErrorMsg(null);
            try {
              await deleteAccount.mutateAsync({ id });
              setCalibratingId(null);
            } catch (error) {
              setErrorMsg(
                error instanceof Error ? error.message : "归档账户失败，请重试。",
              );
            }
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={[styles.safeArea, { backgroundColor: theme.bg }]}
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.topRow}>
          <View style={styles.titleBlock}>
            <Text style={[styles.title, { color: theme.text }]}>净值</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              本地汇总资产与负债账户
            </Text>
          </View>
          <Pressable
            onPress={() => {
              setErrorMsg(null);
              setShowAddForm((prev) => !prev);
            }}
            style={[styles.addPill, { backgroundColor: theme.accent }]}
          >
            <Ionicons name="add" size={16} color="#FFFFFF" />
            <Text style={styles.addPillText}>添加账户</Text>
          </Pressable>
        </View>

        {errorMsg ? (
          <View
            style={[styles.errorBox, { backgroundColor: theme.dangerSoft }]}
          >
            <Text style={{ color: theme.danger, fontSize: 13 }}>
              {errorMsg}
            </Text>
          </View>
        ) : null}

        {isError ? (
          <QueryStateCard
            mode="error"
            error={queryError}
            onRetry={() => {
              void netWorthQuery.refetch();
              void historyQuery.refetch();
            }}
          />
        ) : isLoading ? (
          <QueryStateCard mode="loading" />
        ) : (
          <>
            {showAddForm && (
              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  新增账户
                </Text>
                <TextInput
                  value={nameInput}
                  onChangeText={setNameInput}
                  placeholder="账户名称（例如：日常支票账户）"
                  placeholderTextColor={theme.textMuted}
                  style={[
                    styles.input,
                    { color: theme.text, borderColor: theme.border },
                  ]}
                />
                <View style={styles.chipWrap}>
                  {ACCOUNT_KINDS.map((kind) => {
                    const active = kindInput === kind;
                    return (
                      <Pressable
                        key={kind}
                        onPress={() => setKindInput(kind)}
                        style={[
                          styles.chip,
                          {
                            backgroundColor: active
                              ? theme.accentSoft
                              : theme.surfaceSubtle,
                            borderColor: active ? theme.accent : "transparent",
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: "600",
                            color: active ? theme.accent : theme.text,
                          }}
                        >
                          {ACCOUNT_KIND_LABELS[kind]}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <TextInput
                  value={openingInput}
                  onChangeText={setOpeningInput}
                  placeholder="期初余额（信用卡/负债填当前欠款）"
                  placeholderTextColor={theme.textMuted}
                  keyboardType="numbers-and-punctuation"
                  style={[
                    styles.input,
                    { color: theme.text, borderColor: theme.border },
                  ]}
                />
                <Pressable
                  onPress={handleAddAccount}
                  disabled={addAccount.isPending}
                  style={[styles.primaryBtn, { backgroundColor: theme.accent }]}
                >
                  <Text style={{ color: "#FFFFFF", fontWeight: "600" }}>
                    保存账户
                  </Text>
                </Pressable>
              </View>
            )}

            <View
              style={[
                styles.card,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <View style={styles.cardHeader}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  当前净值（CAD）
                </Text>
                <Pressable
                  onPress={handleRecordSnapshot}
                  disabled={recordSnapshot.isPending}
                >
                  <Text style={[styles.link, { color: theme.accent }]}>
                    记录本月快照
                  </Text>
                </Pressable>
              </View>
              <Text style={[styles.bigAmount, { color: theme.text }]}>
                {fmtMoney(netWorth?.netWorthCents ?? 0)}
              </Text>
              <View style={styles.kindGrid}>
                <Text style={[styles.kindStat, { color: theme.textSecondary }]}>
                  现金 {fmtMoney(netWorth?.cashCents ?? 0)}
                </Text>
                <Text style={[styles.kindStat, { color: theme.textSecondary }]}>
                  投资 {fmtMoney(netWorth?.investmentCents ?? 0)}
                </Text>
                <Text style={[styles.kindStat, { color: theme.textSecondary }]}>
                  信用卡 {fmtMoney(netWorth?.creditCardCents ?? 0)}
                </Text>
                <Text style={[styles.kindStat, { color: theme.textSecondary }]}>
                  负债 {fmtMoney(netWorth?.liabilityCents ?? 0)}
                </Text>
              </View>
            </View>

            {accounts.length === 0 ? (
              <View
                style={[
                  styles.emptyCard,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <View
                  style={[
                    styles.iconBadge,
                    { backgroundColor: theme.accentSoft },
                  ]}
                >
                  <Ionicons
                    name="stats-chart-outline"
                    size={24}
                    color={theme.accent}
                  />
                </View>
                <Text style={[styles.emptyTitle, { color: theme.text }]}>
                  尚未添加账户
                </Text>
                <Text
                  style={[styles.emptyHint, { color: theme.textSecondary }]}
                >
                  添加现金、投资、信用卡或负债账户后，这里会显示净值变化。
                </Text>
              </View>
            ) : (
              ACCOUNT_KINDS.map((kind) => {
                const list = accounts.filter((a) => a.kind === kind);
                if (list.length === 0) return null;
                return (
                  <View
                    key={kind}
                    style={[
                      styles.card,
                      {
                        backgroundColor: theme.surface,
                        borderColor: theme.border,
                      },
                    ]}
                  >
                    <Text style={[styles.sectionTitle, { color: theme.text }]}>
                      {ACCOUNT_KIND_LABELS[kind]}
                    </Text>
                    {list.map((acc) => {
                      const isCalibrating = calibratingId === acc.id;
                      return (
                        <View
                          key={acc.id}
                          style={[
                            styles.accBlock,
                            { borderTopColor: theme.border },
                          ]}
                        >
                          <Pressable
                            onPress={() => {
                              setErrorMsg(null);
                              if (isCalibrating) {
                                setCalibratingId(null);
                              } else {
                                setCalibratingId(acc.id);
                                setCalibrateInput(
                                  centsToDollarInput(acc.balanceCents),
                                );
                              }
                            }}
                            style={styles.accRow}
                          >
                            <Text
                              style={[styles.accName, { color: theme.text }]}
                            >
                              {acc.name}
                            </Text>
                            <Text
                              style={[styles.accBal, { color: theme.text }]}
                            >
                              {fmtMoney(acc.balanceCents)}
                            </Text>
                          </Pressable>

                          {isCalibrating && (
                            <View style={styles.calibBox}>
                              <View style={styles.editRow}>
                                <TextInput
                                  value={calibrateInput}
                                  onChangeText={setCalibrateInput}
                                  placeholder="当前实际余额"
                                  placeholderTextColor={theme.textMuted}
                                  keyboardType="numbers-and-punctuation"
                                  style={[
                                    styles.input,
                                    {
                                      flex: 1,
                                      color: theme.text,
                                      borderColor: theme.border,
                                    },
                                  ]}
                                />
                                <Pressable
                                  onPress={() => handleCalibrate(acc.id)}
                                  disabled={calibrateAccount.isPending}
                                  style={[
                                    styles.saveBtn,
                                    { backgroundColor: theme.accent },
                                  ]}
                                >
                                  <Text
                                    style={{
                                      color: "#FFFFFF",
                                      fontWeight: "600",
                                    }}
                                  >
                                    校准
                                  </Text>
                                </Pressable>
                              </View>
                              <Pressable
                                onPress={() =>
                                  handleDeleteAccount(acc.id, acc.name)
                                }
                                disabled={deleteAccount.isPending}
                              >
                                <Text
                                  style={{
                                    color: theme.danger,
                                    fontSize: 12,
                                    fontWeight: "600",
                                  }}
                                >
                                  归档此账户
                                </Text>
                              </Pressable>
                            </View>
                          )}
                        </View>
                      );
                    })}
                  </View>
                );
              })
            )}

            {snapshots.length > 0 && (
              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  月度净值记录
                </Text>
                {snapshots.map((snap) => (
                  <View
                    key={snap.month}
                    style={[styles.snapRow, { borderTopColor: theme.border }]}
                  >
                    <Text
                      style={[
                        styles.snapMonth,
                        { color: theme.textSecondary },
                      ]}
                    >
                      {monthTitle(snap.month)}
                    </Text>
                    <Text style={[styles.snapBal, { color: theme.text }]}>
                      {fmtMoney(snap.netWorthCents)}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32, gap: 14 },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 12,
  },
  titleBlock: { flex: 1, gap: 4 },
  title: { fontSize: 28, fontWeight: "700", letterSpacing: -0.4 },
  subtitle: { fontSize: 13 },
  addPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  addPillText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  errorBox: { borderRadius: 12, padding: 12 },
  card: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 10,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  label: { fontSize: 13, fontWeight: "500" },
  link: { fontSize: 13, fontWeight: "600" },
  bigAmount: {
    fontSize: 32,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  kindGrid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
  kindStat: { fontSize: 12, fontVariant: ["tabular-nums"] },
  sectionTitle: { fontSize: 16, fontWeight: "700" },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
  },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  primaryBtn: { borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  emptyCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingVertical: 28,
    alignItems: "center",
    gap: 10,
  },
  iconBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 16, fontWeight: "600", textAlign: "center" },
  emptyHint: { fontSize: 13, lineHeight: 19, textAlign: "center" },
  accBlock: {
    gap: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  accRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  accName: { fontSize: 15, fontWeight: "500" },
  accBal: { fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] },
  calibBox: { gap: 8 },
  editRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  saveBtn: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  snapRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  snapMonth: { fontSize: 14 },
  snapBal: { fontSize: 14, fontWeight: "600", fontVariant: ["tabular-nums"] },
});
