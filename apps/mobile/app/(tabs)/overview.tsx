import { StyleSheet, Text, View } from "react-native";
import { TabScreenShell } from "../../src/components/TabScreenShell";
import { getEmptyMonthlySpend } from "../../src/core";
import { useTheme } from "../../src/theme";

export default function OverviewScreen() {
  const theme = useTheme();
  const monthlySpend = getEmptyMonthlySpend();

  return (
    <TabScreenShell
      title="总览"
      subtitle="只统计你已确认入账的收支（CAD）"
      icon="pie-chart-outline"
      emptyTitle="本月还没有已入账支出"
      emptyHint="放行收件箱里的账目后，这里会汇总本月支出和分类占比。"
      summary={
        <View
          style={[
            styles.summaryCard,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>
            本月支出
          </Text>
          <Text style={[styles.summaryAmount, { color: theme.text }]}>
            {monthlySpend}
          </Text>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  summaryCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingVertical: 18,
    gap: 6,
  },
  summaryLabel: {
    fontSize: 13,
    fontWeight: "500",
  },
  summaryAmount: {
    fontSize: 32,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
    letterSpacing: -0.6,
  },
});
