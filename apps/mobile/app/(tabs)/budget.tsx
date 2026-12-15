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
import { MonthSwitcher } from "../../src/components/MonthSwitcher";
import { QueryStateCard } from "../../src/components/QueryStateCard";
import {
  categoryLabel,
  centsToDollarInput,
  daysRemainingExcludingToday,
  fmtMoney,
  isBudgetPaidOff,
  isCurrentMonth,
  isFixedBudgetCategory,
  parseDollarsToCents,
} from "../../src/core";
import { useLedgerContext } from "../../src/hooks/LedgerProvider";
import {
  useCategories,
  useLedgerMutations,
  useMonthOverview,
} from "../../src/hooks/useLedgerData";
import { resolveBudgetBarColor, useTheme } from "../../src/theme";

export default function BudgetScreen() {
  const theme = useTheme();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const { ledger, currentMonth, setCurrentMonth, rootResetEpoch } =
    useLedgerContext();
  const overviewQuery = useMonthOverview(ledger, currentMonth);
  const catQuery = useCategories(ledger);
  const { setMonthlyBudget, setCategoryBudget } = useLedgerMutations(ledger);

  const [editingMonthly, setEditingMonthly] = useState(false);
  const [monthlyInput, setMonthlyInput] = useState("");
  const [editingCategory, setEditingCategory] = useState<string | null>(null);
  const [catLimitInput, setCatLimitInput] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setEditingMonthly(false);
    setEditingCategory(null);
    setErrorMsg(null);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [rootResetEpoch]);

  const overview = overviewQuery.data;
  const isError = overviewQuery.isError || catQuery.isError;
  const queryError = overviewQuery.error ?? catQuery.error;
  const isLoading =
    (overviewQuery.isPending && !overview) ||
    (catQuery.isPending && !catQuery.data);

  const expenseCategories = (catQuery.data?.categories ?? []).filter(
    (c) => c.type === "expense",
  );
  const catDisplayMap = new Map(
    expenseCategories.map((c) => [c.name, c.displayName]),
  );
  const spentByCategory = new Map(
    (overview?.byCategory ?? []).map((r) => [r.category, r.totalCents]),
  );
  const budgetByCategory = new Map(
    (overview?.categoryBudgets ?? []).map((b) => [b.category, b.limitCents]),
  );

  const monthlyBudgetCents = overview?.monthlyBudgetCents ?? null;
  const totalSpentCents = overview?.totalExpenseCents ?? 0;
  const remainingCents =
    monthlyBudgetCents !== null ? monthlyBudgetCents - totalSpentCents : null;
  const daysLeft = isCurrentMonth(currentMonth)
    ? Math.max(1, daysRemainingExcludingToday(currentMonth))
    : daysRemainingExcludingToday(currentMonth);

  const handleSaveMonthly = async () => {
    setErrorMsg(null);
    const trimmed = monthlyInput.trim();
    const parsed = trimmed ? parseDollarsToCents(trimmed) : null;
    if (trimmed && parsed === null) {
      setErrorMsg("请输入有效的月预算金额（如 3000.00）。");
      return;
    }
    try {
      await setMonthlyBudget.mutateAsync({ amountCents: parsed });
      setEditingMonthly(false);
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : "保存月预算失败，请重试。",
      );
    }
  };

  const handleSaveCategoryLimit = async (category: string) => {
    setErrorMsg(null);
    const trimmed = catLimitInput.trim();
    const parsed = trimmed ? parseDollarsToCents(trimmed) : null;
    if (trimmed && (parsed === null || parsed <= 0)) {
      setErrorMsg("分类预算需大于 0（留空可清除上限）。");
      return;
    }
    try {
      await setCategoryBudget.mutateAsync({ category, limitCents: parsed });
      setEditingCategory(null);
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : "保存分类预算失败，请重试。",
      );
    }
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
        <View style={styles.header}>
          <Text style={[styles.title, { color: theme.text }]}>预算</Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            按月跟踪各类别支出进度
          </Text>
        </View>

        <MonthSwitcher month={currentMonth} onChange={setCurrentMonth} />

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
                styles.card,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <View style={styles.cardHeader}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>
                  月度总预算
                </Text>
                <Pressable
                  onPress={() => {
                    setErrorMsg(null);
                    setMonthlyInput(
                      monthlyBudgetCents !== null
                        ? centsToDollarInput(monthlyBudgetCents)
                        : "",
                    );
                    setEditingMonthly((prev) => !prev);
                  }}
                >
                  <Text style={[styles.link, { color: theme.accent }]}>
                    {editingMonthly
                      ? "取消"
                      : monthlyBudgetCents !== null
                        ? "调整"
                        : "设置"}
                  </Text>
                </Pressable>
              </View>

              {editingMonthly ? (
                <View style={styles.editRow}>
                  <TextInput
                    value={monthlyInput}
                    onChangeText={setMonthlyInput}
                    placeholder="输入预算金额（留空清除）"
                    placeholderTextColor={theme.textMuted}
                    keyboardType="decimal-pad"
                    style={[
                      styles.input,
                      { color: theme.text, borderColor: theme.border },
                    ]}
                  />
                  <Pressable
                    onPress={handleSaveMonthly}
                    disabled={setMonthlyBudget.isPending}
                    style={[styles.saveBtn, { backgroundColor: theme.accent }]}
                  >
                    <Text style={{ color: "#FFFFFF", fontWeight: "600" }}>
                      保存
                    </Text>
                  </Pressable>
                </View>
              ) : monthlyBudgetCents !== null ? (
                <>
                  <Text style={[styles.bigNum, { color: theme.text }]}>
                    {fmtMoney(monthlyBudgetCents)}
                  </Text>
                  <View
                    style={[
                      styles.track,
                      { backgroundColor: theme.surfaceSubtle },
                    ]}
                  >
                    <View
                      style={[
                        styles.fill,
                        {
                          width: `${Math.min(
                            100,
                            monthlyBudgetCents > 0
                              ? Math.max(
                                  0,
                                  (totalSpentCents / monthlyBudgetCents) * 100,
                                )
                              : 0,
                          )}%`,
                          backgroundColor: resolveBudgetBarColor(
                            totalSpentCents,
                            monthlyBudgetCents,
                            undefined,
                            theme,
                          ),
                        },
                      ]}
                    />
                  </View>
                  <Text style={[styles.meta, { color: theme.textSecondary }]}>
                    已支出 {fmtMoney(totalSpentCents)} · 剩余{" "}
                    {fmtMoney(remainingCents ?? 0)}
                  </Text>
                  {daysLeft > 0 && overview?.dailyRemainingCents !== null && (
                    <Text style={[styles.dailyText, { color: theme.accent }]}>
                      每天可花 {fmtMoney(overview?.dailyRemainingCents ?? 0)} ·
                      本月剩余 {daysLeft} 天
                    </Text>
                  )}
                </>
              ) : (
                <Text style={[styles.meta, { color: theme.textSecondary }]}>
                  月总预算未设置。设好后这里显示剩余可花和每天可花。
                </Text>
              )}
            </View>

            <View
              style={[
                styles.card,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                分类预算
              </Text>
              {expenseCategories.map((cat) => {
                const limitCents = budgetByCategory.get(cat.name) ?? null;
                const spentCents = spentByCategory.get(cat.name) ?? 0;
                const isEditing = editingCategory === cat.name;
                const fixed = isFixedBudgetCategory(cat.name);
                const paidOff =
                  limitCents !== null &&
                  isBudgetPaidOff(cat.name, spentCents, limitCents);
                return (
                  <View
                    key={cat.name}
                    style={[styles.catBlock, { borderTopColor: theme.border }]}
                  >
                    <View style={styles.catRow}>
                      <View style={styles.catLeft}>
                        <View
                          style={[styles.dot, { backgroundColor: cat.color }]}
                        />
                        <Text style={[styles.catName, { color: theme.text }]}>
                          {catDisplayMap.get(cat.name) ??
                            categoryLabel(cat.name)}
                        </Text>
                        {fixed && limitCents !== null && (
                          <Text
                            style={[
                              styles.badge,
                              {
                                color: paidOff
                                  ? theme.success
                                  : theme.textMuted,
                              },
                            ]}
                          >
                            {paidOff ? "已缴清" : "固定账单"}
                          </Text>
                        )}
                      </View>
                      <Pressable
                        onPress={() => {
                          setErrorMsg(null);
                          if (isEditing) {
                            setEditingCategory(null);
                          } else {
                            setEditingCategory(cat.name);
                            setCatLimitInput(
                              limitCents !== null
                                ? centsToDollarInput(limitCents)
                                : "",
                            );
                          }
                        }}
                      >
                        <Text
                          style={[styles.limitLabel, { color: theme.accent }]}
                        >
                          {limitCents !== null
                            ? `${fmtMoney(spentCents)} / ${fmtMoney(limitCents)}`
                            : "设上限"}
                        </Text>
                      </Pressable>
                    </View>

                    {limitCents !== null && (
                      <View
                        style={[
                          styles.track,
                          { backgroundColor: theme.surfaceSubtle },
                        ]}
                      >
                        <View
                          style={[
                            styles.fill,
                            {
                              width: `${Math.min(
                                100,
                                Math.max(0, (spentCents / limitCents) * 100),
                              )}%`,
                              backgroundColor: resolveBudgetBarColor(
                                spentCents,
                                limitCents,
                                cat.name,
                                theme,
                              ),
                            },
                          ]}
                        />
                      </View>
                    )}

                    {isEditing && (
                      <View style={styles.editRow}>
                        <TextInput
                          value={catLimitInput}
                          onChangeText={setCatLimitInput}
                          placeholder="上限金额（留空清除）"
                          placeholderTextColor={theme.textMuted}
                          keyboardType="decimal-pad"
                          style={[
                            styles.input,
                            { color: theme.text, borderColor: theme.border },
                          ]}
                        />
                        <Pressable
                          onPress={() => handleSaveCategoryLimit(cat.name)}
                          disabled={setCategoryBudget.isPending}
                          style={[
                            styles.saveBtn,
                            { backgroundColor: theme.accent },
                          ]}
                        >
                          <Text style={{ color: "#FFFFFF", fontWeight: "600" }}>
                            确定
                          </Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          </>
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
  sectionTitle: { fontSize: 16, fontWeight: "700" },
  link: { fontSize: 14, fontWeight: "600" },
  bigNum: {
    fontSize: 28,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  track: { height: 8, borderRadius: 4, overflow: "hidden" },
  fill: { height: "100%", borderRadius: 4 },
  meta: { fontSize: 13, fontVariant: ["tabular-nums"] },
  dailyText: { fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] },
  editRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  input: {
    flex: 1,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
  },
  saveBtn: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  catBlock: {
    gap: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  catRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  catLeft: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  catName: { fontSize: 14, fontWeight: "500" },
  badge: { fontSize: 11, fontWeight: "600" },
  limitLabel: { fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] },
});
