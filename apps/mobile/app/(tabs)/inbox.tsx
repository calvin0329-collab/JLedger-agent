import { useEffect, useRef, type ComponentRef } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { QueryStateCard } from "../../src/components/QueryStateCard";
import { categoryLabel, fmtMoney } from "../../src/core";
import { useLedgerContext } from "../../src/hooks/LedgerProvider";
import { useCategories, useMonthOverview } from "../../src/hooks/useLedgerData";
import { useTheme } from "../../src/theme";

export default function InboxScreen() {
  const theme = useTheme();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const { ledger, currentMonth, rootResetEpoch } = useLedgerContext();
  const overviewQuery = useMonthOverview(ledger, currentMonth);
  const catQuery = useCategories(ledger);

  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [rootResetEpoch]);

  const catDisplayMap = new Map(
    (catQuery.data?.categories ?? []).map((c) => [c.name, c.displayName]),
  );
  const pendingByCategory = overviewQuery.data?.pendingByCategory ?? [];
  const pendingCount = pendingByCategory.reduce((sum, r) => sum + r.count, 0);
  const pendingTotalCents = pendingByCategory.reduce(
    (sum, r) => sum + r.totalCents,
    0,
  );

  const isError = overviewQuery.isError || catQuery.isError;
  const queryError = overviewQuery.error ?? catQuery.error;
  const isLoading =
    (overviewQuery.isPending && !overviewQuery.data) ||
    (catQuery.isPending && !catQuery.data);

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
        <View style={styles.header}>
          <Text style={[styles.title, { color: theme.text }]}>收件箱</Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            待确认记录不计入统计，放行后才入账
          </Text>
        </View>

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
        ) : pendingCount > 0 ? (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>
              本月待确认支出（{pendingCount} 笔）
            </Text>
            <Text style={[styles.summaryAmount, { color: theme.text }]}>
              {fmtMoney(pendingTotalCents)}
            </Text>
            {pendingByCategory.map((row) => (
              <View
                key={row.category}
                style={[styles.pendingRow, { borderTopColor: theme.border }]}
              >
                <Text style={[styles.pendingCat, { color: theme.text }]}>
                  {catDisplayMap.get(row.category) ??
                    categoryLabel(row.category)}{" "}
                  · {row.count} 笔
                </Text>
                <Text style={[styles.pendingAmt, { color: theme.text }]}>
                  {fmtMoney(row.totalCents)}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View
              style={[styles.iconBadge, { backgroundColor: theme.accentSoft }]}
            >
              <Ionicons
                name="file-tray-outline"
                size={24}
                color={theme.accent}
              />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              暂无待确认账目
            </Text>
            <Text style={[styles.emptyHint, { color: theme.textSecondary }]}>
              新记账或识别出的账单会先停在这里，确认无误后再入账。审批放行、右滑放行与自动学习将在下一阶段上线。
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32, gap: 14 },
  header: { gap: 4 },
  title: { fontSize: 28, fontWeight: "700", letterSpacing: -0.4 },
  subtitle: { fontSize: 13 },
  card: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
    gap: 10,
  },
  summaryLabel: { fontSize: 13, fontWeight: "500" },
  summaryAmount: {
    fontSize: 28,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  pendingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  pendingCat: { fontSize: 14, fontWeight: "500" },
  pendingAmt: { fontSize: 14, fontWeight: "600", fontVariant: ["tabular-nums"] },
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
});
