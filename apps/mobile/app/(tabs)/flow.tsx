import { useEffect, useRef, useState, type ComponentRef } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { MonthSwitcher } from "../../src/components/MonthSwitcher";
import { QueryStateCard } from "../../src/components/QueryStateCard";
import { TransactionDetailModal } from "../../src/components/TransactionDetailModal";
import { categoryLabel, dayHeading, fmtMoney, type TxType } from "../../src/core";
import { computeConfirmedDayTotals } from "../../src/data";
import { useLedgerContext } from "../../src/hooks/LedgerProvider";
import {
  useCategories,
  useFlow,
  useLedgerMutations,
  useNetWorth,
  type FlowItem,
} from "../../src/hooks/useLedgerData";
import { useTheme } from "../../src/theme";

const TYPE_FILTERS: readonly { value: TxType | null; label: string }[] = [
  { value: null, label: "全部" },
  { value: "expense", label: "支出" },
  { value: "income", label: "收入" },
  { value: "transfer", label: "转账" },
];

export default function FlowScreen() {
  const theme = useTheme();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const {
    ledger,
    currentMonth,
    setCurrentMonth,
    openAddModal,
    rootResetEpoch,
  } = useLedgerContext();

  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<TxType | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<FlowItem | null>(null);

  useEffect(() => {
    setQuery("");
    setTypeFilter(null);
    setCategoryFilter(null);
    setSelectedItem(null);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [rootResetEpoch]);

  const flowQuery = useFlow(ledger, {
    month: currentMonth,
    type: typeFilter,
    category: categoryFilter,
    query,
  });
  const catQuery = useCategories(ledger);
  const netWorthQuery = useNetWorth(ledger);
  const { deleteTx } = useLedgerMutations(ledger);

  const items = flowQuery.data?.items ?? [];
  const categories = catQuery.data?.categories ?? [];
  const categoryDisplayMap = new Map(
    categories.map((c) => [c.name, c.displayName]),
  );
  const accountNameMap = new Map(
    (netWorthQuery.data?.accounts ?? []).map((a) => [a.id, a.name]),
  );

  const isError =
    flowQuery.isError || catQuery.isError || netWorthQuery.isError;
  const queryError =
    flowQuery.error ?? catQuery.error ?? netWorthQuery.error;
  const isLoading =
    (flowQuery.isPending && !flowQuery.data) ||
    (catQuery.isPending && !catQuery.data) ||
    (netWorthQuery.isPending && !netWorthQuery.data);

  const dayTotalsMap = new Map(
    computeConfirmedDayTotals(items).map((d) => [d.date, d]),
  );

  const groupedByDate: Array<{ date: string; rows: FlowItem[] }> = [];
  for (const row of items) {
    const last = groupedByDate[groupedByDate.length - 1];
    if (last && last.date === row.date) {
      last.rows.push(row);
    } else {
      groupedByDate.push({ date: row.date, rows: [row] });
    }
  }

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
            <Text style={[styles.title, { color: theme.text }]}>流水</Text>
            <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
              已入账的每一笔收支与明细
            </Text>
          </View>
          <Pressable
            onPress={() => openAddModal()}
            style={[styles.addPill, { backgroundColor: theme.accent }]}
          >
            <Ionicons name="add" size={16} color="#FFFFFF" />
            <Text style={styles.addPillText}>记一笔</Text>
          </Pressable>
        </View>

        <MonthSwitcher month={currentMonth} onChange={setCurrentMonth} />

        <View
          style={[
            styles.searchBox,
            { backgroundColor: theme.surface, borderColor: theme.border },
          ]}
        >
          <Ionicons name="search-outline" size={16} color={theme.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="搜索商户、备注、分类或商品名"
            placeholderTextColor={theme.textMuted}
            style={[styles.searchInput, { color: theme.text }]}
          />
          {query ? (
            <Pressable onPress={() => setQuery("")}>
              <Ionicons
                name="close-circle"
                size={16}
                color={theme.textMuted}
              />
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {TYPE_FILTERS.map((opt) => {
            const active = typeFilter === opt.value;
            return (
              <Pressable
                key={opt.label}
                onPress={() => setTypeFilter(opt.value)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? theme.accent : theme.surface,
                    borderColor: active ? theme.accent : theme.border,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: "600",
                    color: active ? "#FFFFFF" : theme.text,
                  }}
                >
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
          {categories
            .filter((c) => !typeFilter || c.type === typeFilter)
            .map((cat) => {
              const active = categoryFilter === cat.name;
              return (
                <Pressable
                  key={cat.name}
                  onPress={() =>
                    setCategoryFilter(active ? null : cat.name)
                  }
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active
                        ? theme.accentSoft
                        : theme.surface,
                      borderColor: active ? theme.accent : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 13,
                      color: active ? theme.accent : theme.textSecondary,
                    }}
                  >
                    {cat.displayName}
                  </Text>
                </Pressable>
              );
            })}
        </ScrollView>

        {isError ? (
          <QueryStateCard
            mode="error"
            error={queryError}
            onRetry={() => {
              void flowQuery.refetch();
              void catQuery.refetch();
              void netWorthQuery.refetch();
            }}
          />
        ) : isLoading ? (
          <QueryStateCard mode="loading" />
        ) : groupedByDate.length === 0 ? (
          <View
            style={[
              styles.emptyCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View
              style={[styles.iconBadge, { backgroundColor: theme.accentSoft }]}
            >
              <Ionicons name="list-outline" size={24} color={theme.accent} />
            </View>
            <Text style={[styles.emptyTitle, { color: theme.text }]}>
              本月暂无匹配流水
            </Text>
            <Text style={[styles.emptyHint, { color: theme.textSecondary }]}>
              记一笔账或调整筛选条件后，记录会按日期排列在这里。
            </Text>
          </View>
        ) : (
          groupedByDate.map((group) => {
            const dayTotal = dayTotalsMap.get(group.date);
            return (
              <View
                key={group.date}
                style={[
                  styles.dayCard,
                  { backgroundColor: theme.surface, borderColor: theme.border },
                ]}
              >
                <View style={styles.dayHeader}>
                  <Text
                    style={[styles.dayTitle, { color: theme.textSecondary }]}
                  >
                    {dayHeading(group.date)}
                  </Text>
                  {dayTotal && (
                    <Text
                      style={[styles.daySum, { color: theme.textSecondary }]}
                    >
                      {dayTotal.expenseCents !== 0
                        ? `支出 ${fmtMoney(dayTotal.expenseCents)}`
                        : `收入 ${fmtMoney(dayTotal.incomeCents)}`}
                    </Text>
                  )}
                </View>

                {group.rows.map((row) => {
                  const catDisplay =
                    categoryDisplayMap.get(row.category) ??
                    categoryLabel(row.category);
                  const titleText = row.merchant || catDisplay;
                  const subNote =
                    row.note ||
                    (row.merchant
                      ? row.subcategory
                        ? `${catDisplay} · ${row.subcategory}`
                        : catDisplay
                      : row.subcategory);
                  return (
                    <Pressable
                      key={row.id}
                      onPress={() => setSelectedItem(row)}
                      style={[styles.txRow, { borderTopColor: theme.border }]}
                    >
                      <View style={styles.txLeft}>
                        <View style={styles.txTitleRow}>
                          <Text
                            numberOfLines={1}
                            style={[styles.txTitle, { color: theme.text }]}
                          >
                            {titleText}
                          </Text>
                          {row.status === "pending" && (
                            <View
                              style={[
                                styles.pendingTag,
                                { backgroundColor: theme.warningSoft },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.pendingTagText,
                                  { color: theme.warning },
                                ]}
                              >
                                待确认
                              </Text>
                            </View>
                          )}
                        </View>
                        {subNote ? (
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.txNote,
                              { color: theme.textMuted },
                            ]}
                          >
                            {subNote}
                          </Text>
                        ) : null}
                      </View>
                      <Text
                        style={[
                          styles.txAmount,
                          {
                            color:
                              row.type === "income"
                                ? theme.success
                                : theme.text,
                          },
                        ]}
                      >
                        {fmtMoney(row.amountCents)}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            );
          })
        )}
      </ScrollView>

      <TransactionDetailModal
        visible={selectedItem !== null}
        item={selectedItem}
        categoryDisplayMap={categoryDisplayMap}
        accountNameMap={accountNameMap}
        onClose={() => setSelectedItem(null)}
        onEdit={(item) => {
          setSelectedItem(null);
          openAddModal(item);
        }}
        onDelete={async (id) => {
          await deleteTx.mutateAsync({ id });
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32, gap: 12 },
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
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  searchInput: { flex: 1, fontSize: 14 },
  filterRow: { gap: 8, paddingVertical: 2 },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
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
  dayCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 10,
  },
  dayHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  dayTitle: { fontSize: 13, fontWeight: "600" },
  daySum: { fontSize: 12, fontVariant: ["tabular-nums"] },
  txRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  txLeft: { flex: 1, gap: 2 },
  txTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  txTitle: { fontSize: 15, fontWeight: "500", flexShrink: 1 },
  pendingTag: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  pendingTagText: { fontSize: 11, fontWeight: "600" },
  txNote: { fontSize: 12 },
  txAmount: { fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] },
});
