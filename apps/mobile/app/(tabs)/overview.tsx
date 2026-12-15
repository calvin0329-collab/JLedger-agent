import { useEffect, useRef, type ComponentRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { MonthSwitcher } from "../../src/components/MonthSwitcher";
import { QueryStateCard } from "../../src/components/QueryStateCard";
import {
  categoryLabel,
  categoryMeta,
  fmtMoney,
  getEmptyMonthlySpend,
} from "../../src/core";
import { useLedgerContext } from "../../src/hooks/LedgerProvider";
import { useCategories, useMonthOverview } from "../../src/hooks/useLedgerData";
import { useTheme } from "../../src/theme";

export default function OverviewScreen() {
  const theme = useTheme();
  const router = useRouter();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const {
    ledger,
    currentMonth,
    setCurrentMonth,
    openAddModal,
    openSettingsModal,
    rootResetEpoch,
  } = useLedgerContext();
  const overviewQuery = useMonthOverview(ledger, currentMonth);
  const catQuery = useCategories(ledger);

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [rootResetEpoch]);

  const overview = overviewQuery.data;
  const catInfoMap = new Map(
    (catQuery.data?.categories ?? []).map((c) => [c.name, c]),
  );

  const isError = overviewQuery.isError || catQuery.isError;
  const queryError = overviewQuery.error ?? catQuery.error;
  const isLoading =
    (overviewQuery.isPending && !overview) ||
    (catQuery.isPending && !catQuery.data);

  const totalExpenseCents = overview?.totalExpenseCents ?? 0;
  const totalIncomeCents = overview?.totalIncomeCents ?? 0;
  const netCashFlowCents = overview?.netCashFlowCents ?? 0;
  const monthlySpendDisplay =
    totalExpenseCents === 0
      ? getEmptyMonthlySpend()
      : fmtMoney(totalExpenseCents);
  const byCategory = overview?.byCategory ?? [];

  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={[styles.safeArea, { backgroundColor: theme.bg }]}
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.topRow}>
          <View style={styles.titleBlock}>
            <Text style={[styles.title, { color: theme.text }]}>总览</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              只统计你已确认入账的收支（CAD）
            </Text>
          </View>
          <View style={styles.actionsRow}>
            <Pressable
              accessibilityLabel="记一笔"
              onPress={() => openAddModal()}
              style={[styles.addPill, { backgroundColor: theme.accent }]}
            >
              <Ionicons name="add" size={16} color="#FFFFFF" />
              <Text style={styles.addPillText}>记一笔</Text>
            </Pressable>
            <Pressable
              accessibilityLabel="设置与数据"
              onPress={openSettingsModal}
              style={[
                styles.iconBtn,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Ionicons
                name="settings-outline"
                size={18}
                color={theme.text}
              />
            </Pressable>
          </View>
        </View>

        <MonthSwitcher month={currentMonth} onChange={setCurrentMonth} />

        {isError ? (
          <QueryStateCard
            mode="error"
            error={queryError}
            onRetry={() => {
              void overviewQuery.refetch();
              void catQuery.refetch();
            }}
          />
        ) : isLoading ? (
          <QueryStateCard mode="loading" />
        ) : (
          <>
            <View
              style={[
                styles.summaryCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text
                style={[styles.summaryLabel, { color: theme.textSecondary }]}
              >
                本月支出
              </Text>
              <Text style={[styles.summaryAmount, { color: theme.text }]}>
                {monthlySpendDisplay}
              </Text>

              <View style={styles.subStatsRow}>
                <Text style={[styles.subStat, { color: theme.textSecondary }]}>
                  收入 {fmtMoney(totalIncomeCents)}
                </Text>
                <Text style={[styles.subStat, { color: theme.textSecondary }]}>
                  结余 {fmtMoney(netCashFlowCents)}
                </Text>
              </View>

              {overview?.dailyRemainingCents !== null &&
              overview?.dailyRemainingCents !== undefined ? (
                <Text style={[styles.dailyAllow, { color: theme.accent }]}>
                  每天还能花 {fmtMoney(overview.dailyRemainingCents)}
                </Text>
              ) : (
                <Pressable onPress={() => router.push("/(tabs)/budget")}>
                  <Text style={[styles.dailyLink, { color: theme.textMuted }]}>
                    设置月预算后，这里显示每天还能花多少 →
                  </Text>
                </Pressable>
              )}
            </View>

            {byCategory.length === 0 ? (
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
                    name="pie-chart-outline"
                    size={24}
                    color={theme.accent}
                  />
                </View>
                <Text style={[styles.emptyTitle, { color: theme.text }]}>
                  本月还没有已入账支出
                </Text>
                <Text
                  style={[styles.emptyHint, { color: theme.textSecondary }]}
                >
                  点右上角「记一笔」或放行收件箱账目后，这里会汇总本月支出和分类占比。
                </Text>
              </View>
            ) : (
              <View
                style={[
                  styles.card,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  分类支出
                </Text>
                {byCategory.map((row) => {
                  const info = catInfoMap.get(row.category);
                  const color = info?.color ?? categoryMeta(row.category).color;
                  const label =
                    info?.displayName ?? categoryLabel(row.category);
                  return (
                    <View
                      key={row.category}
                      style={[styles.catRow, { borderTopColor: theme.border }]}
                    >
                      <View style={styles.catLeft}>
                        <View
                          style={[styles.dot, { backgroundColor: color }]}
                        />
                        <Text
                          numberOfLines={1}
                          style={[styles.catName, { color: theme.text }]}
                        >
                          {label}
                        </Text>
                      </View>
                      <Text style={[styles.catAmount, { color: theme.text }]}>
                        {fmtMoney(row.totalCents)}
                      </Text>
                    </View>
                  );
                })}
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
  actionsRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  addPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  addPillText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: "center",
    justifyContent: "center",
  },
  summaryCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingVertical: 18,
    gap: 6,
  },
  summaryLabel: { fontSize: 13, fontWeight: "500" },
  summaryAmount: {
    fontSize: 32,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
    letterSpacing: -0.6,
  },
  subStatsRow: { flexDirection: "row", gap: 16, marginTop: 2 },
  subStat: { fontSize: 13, fontVariant: ["tabular-nums"] },
  dailyAllow: { fontSize: 14, fontWeight: "600", marginTop: 4 },
  dailyLink: { fontSize: 13, marginTop: 4 },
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
  card: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 10,
  },
  sectionTitle: { fontSize: 15, fontWeight: "700" },
  catRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  catLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  catName: { fontSize: 15, fontWeight: "500", flexShrink: 1 },
  catAmount: { fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] },
});
