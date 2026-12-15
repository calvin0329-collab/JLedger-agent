import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { isCurrentMonth, monthTitle, shiftMonth } from "../core";
import { formatLocalMonth } from "../data";
import { useTheme } from "../theme";

interface MonthSwitcherProps {
  month: string;
  onChange: (nextMonth: string) => void;
}

export function MonthSwitcher({ month, onChange }: MonthSwitcherProps) {
  const theme = useTheme();
  const isNow = isCurrentMonth(month);

  return (
    <View
      style={[
        styles.row,
        { backgroundColor: theme.surface, borderColor: theme.border },
      ]}
    >
      <Pressable
        accessibilityLabel="上个月"
        onPress={() => onChange(shiftMonth(month, -1))}
        style={styles.arrowBtn}
      >
        <Ionicons name="chevron-back" size={18} color={theme.text} />
      </Pressable>

      <View style={styles.center}>
        <Text style={[styles.label, { color: theme.text }]}>
          {monthTitle(month)}
        </Text>
        {!isNow && (
          <Pressable onPress={() => onChange(formatLocalMonth(new Date()))}>
            <Text style={[styles.todayChip, { color: theme.accent }]}>
              回本月
            </Text>
          </Pressable>
        )}
      </View>

      <Pressable
        accessibilityLabel="下个月"
        onPress={() => onChange(shiftMonth(month, 1))}
        style={styles.arrowBtn}
      >
        <Ionicons name="chevron-forward" size={18} color={theme.text} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  arrowBtn: {
    padding: 8,
    borderRadius: 8,
  },
  center: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  label: {
    fontSize: 15,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  todayChip: {
    fontSize: 12,
    fontWeight: "600",
  },
});
