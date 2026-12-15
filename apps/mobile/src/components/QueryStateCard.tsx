import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTheme } from "../theme";

interface QueryStateCardProps {
  mode: "loading" | "error";
  error?: unknown;
  onRetry?: () => void;
}

export function QueryStateCard({
  mode,
  error,
  onRetry,
}: QueryStateCardProps) {
  const theme = useTheme();

  if (mode === "loading") {
    return (
      <View
        style={[
          styles.card,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        <ActivityIndicator size="small" color={theme.accent} />
        <Text style={[styles.hint, { color: theme.textSecondary }]}>
          正在读取本地账本…
        </Text>
      </View>
    );
  }

  const detail = error instanceof Error ? error.message : "请重试读取本地数据。";
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.danger },
      ]}
    >
      <Ionicons name="alert-circle-outline" size={24} color={theme.danger} />
      <Text style={[styles.title, { color: theme.danger }]}>读取数据失败</Text>
      <Text style={[styles.hint, { color: theme.textSecondary }]}>{detail}</Text>
      {onRetry && (
        <Pressable
          onPress={onRetry}
          style={[styles.retryBtn, { backgroundColor: theme.accent }]}
        >
          <Text style={styles.retryText}>重试</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 20,
    paddingVertical: 24,
    alignItems: "center",
    gap: 10,
  },
  title: { fontSize: 16, fontWeight: "700" },
  hint: { fontSize: 13, lineHeight: 19, textAlign: "center" },
  retryBtn: {
    borderRadius: 10,
    paddingHorizontal: 18,
    paddingVertical: 9,
    marginTop: 2,
  },
  retryText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
});
