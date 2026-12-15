import { useEffect, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { categoryLabel, fmtMoney, groupLineItems, lineItemMeta } from "../core";
import type { FlowItem } from "../hooks/useLedgerData";
import { useTheme } from "../theme";

interface TransactionDetailModalProps {
  visible: boolean;
  item: FlowItem | null;
  categoryDisplayMap: Map<string, string>;
  accountNameMap: Map<number, string>;
  onClose: () => void;
  onEdit: (item: FlowItem) => void;
  onDelete: (id: number) => Promise<void>;
}

export function TransactionDetailModal({
  visible,
  item,
  categoryDisplayMap,
  accountNameMap,
  onClose,
  onEdit,
  onDelete,
}: TransactionDetailModalProps) {
  const theme = useTheme();
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setErrorMsg(null);
    setDeleting(false);
  }, [visible, item?.id]);

  if (!item) return null;

  const displayCat =
    categoryDisplayMap.get(item.category) ?? categoryLabel(item.category);
  const groups = groupLineItems(item.lineItems);
  const accountName = item.accountId ? accountNameMap.get(item.accountId) : null;
  const toAccountName = item.toAccountId
    ? accountNameMap.get(item.toAccountId)
    : null;

  const typeLabel =
    item.type === "income"
      ? "收入"
      : item.type === "transfer"
        ? "转账"
        : item.amountCents < 0
          ? "退款冲减"
          : "支出";

  const handleDelete = () => {
    if (deleting) return;
    Alert.alert("删除记录", "确定删除这条账目记录吗？删除后无法恢复。", [
      { text: "取消", style: "cancel" },
      {
        text: "删除",
        style: "destructive",
        onPress: async () => {
          setDeleting(true);
          setErrorMsg(null);
          try {
            await onDelete(item.id);
            onClose();
          } catch (error) {
            setErrorMsg(
              error instanceof Error ? error.message : "删除失败，请重试。",
            );
          } finally {
            setDeleting(false);
          }
        },
      },
    ]);
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView
        edges={["top", "bottom", "left", "right"]}
        style={[styles.container, { backgroundColor: theme.bg }]}
      >
        <View style={[styles.navBar, { borderBottomColor: theme.border }]}>
          <Pressable onPress={onClose} style={styles.navBtn}>
            <Text style={[styles.navBtnText, { color: theme.textSecondary }]}>
              关闭
            </Text>
          </Pressable>
          <Text style={[styles.navTitle, { color: theme.text }]}>账目详情</Text>
          <Pressable onPress={() => onEdit(item)} style={styles.navBtn}>
            <Text style={[styles.navBtnText, { color: theme.accent }]}>
              编辑
            </Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          {errorMsg ? (
            <View
              style={[
                styles.errorBox,
                { backgroundColor: theme.dangerSoft, borderColor: theme.danger },
              ]}
            >
              <Text style={[styles.errorText, { color: theme.danger }]}>
                {errorMsg}
              </Text>
            </View>
          ) : null}

          <View
            style={[
              styles.heroCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={styles.badgeRow}>
              <View
                style={[styles.pill, { backgroundColor: theme.surfaceSubtle }]}
              >
                <Text style={[styles.pillText, { color: theme.textSecondary }]}>
                  {typeLabel}
                </Text>
              </View>
              {item.status === "pending" && (
                <View
                  style={[styles.pill, { backgroundColor: theme.warningSoft }]}
                >
                  <Text style={[styles.pillText, { color: theme.warning }]}>
                    待确认
                  </Text>
                </View>
              )}
            </View>
            <Text style={[styles.amount, { color: theme.text }]}>
              {fmtMoney(item.amountCents)}
            </Text>
            <Text style={[styles.merchant, { color: theme.text }]}>
              {item.merchant || displayCat}
            </Text>
            {item.note ? (
              <Text style={[styles.note, { color: theme.textSecondary }]}>
                {item.note}
              </Text>
            ) : null}
          </View>

          <View
            style={[
              styles.metaCard,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <MetaRow label="分类" value={displayCat} />
            {item.subcategory ? (
              <MetaRow label="小类" value={item.subcategory} />
            ) : null}
            <MetaRow
              label="日期"
              value={item.time ? `${item.date} ${item.time}` : item.date}
            />
            {accountName ? (
              <MetaRow
                label={item.type === "transfer" ? "转出账户" : "账户"}
                value={accountName}
              />
            ) : null}
            {toAccountName ? (
              <MetaRow label="转入账户" value={toAccountName} />
            ) : null}
          </View>

          {groups.length > 0 && (
            <View
              style={[
                styles.metaCard,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: theme.text }]}>
                商品明细
              </Text>
              {groups.map((group) => (
                <View key={group.subcategory} style={styles.groupBlock}>
                  <View style={styles.groupHeader}>
                    <Text
                      style={[
                        styles.groupTitle,
                        { color: theme.textSecondary },
                      ]}
                    >
                      {group.subcategory}
                    </Text>
                    <Text
                      style={[
                        styles.groupSubtotal,
                        { color: theme.textSecondary },
                      ]}
                    >
                      {fmtMoney(group.subtotal)}
                    </Text>
                  </View>
                  {group.items.map((line, index) => {
                    const meta = lineItemMeta(line);
                    return (
                      <View
                        key={`${group.subcategory}-${index}`}
                        style={[
                          styles.lineRow,
                          { borderTopColor: theme.border },
                        ]}
                      >
                        <View style={styles.lineLeft}>
                          <Text
                            style={[styles.lineName, { color: theme.text }]}
                          >
                            {line.name}
                          </Text>
                          {meta ? (
                            <Text
                              style={[
                                styles.lineMeta,
                                { color: theme.textMuted },
                              ]}
                            >
                              {meta}
                            </Text>
                          ) : null}
                        </View>
                        <Text
                          style={[styles.lineAmount, { color: theme.text }]}
                        >
                          {fmtMoney(line.amountCents)}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              ))}
            </View>
          )}

          <Pressable
            onPress={handleDelete}
            disabled={deleting}
            style={[
              styles.deleteBtn,
              {
                backgroundColor: theme.dangerSoft,
                borderColor: theme.danger,
                opacity: deleting ? 0.6 : 1,
              },
            ]}
          >
            <Ionicons name="trash-outline" size={18} color={theme.danger} />
            <Text style={[styles.deleteBtnText, { color: theme.danger }]}>
              {deleting ? "正在删除…" : "删除这笔账目"}
            </Text>
          </Pressable>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View style={styles.metaRow}>
      <Text style={[styles.metaLabel, { color: theme.textSecondary }]}>
        {label}
      </Text>
      <Text style={[styles.metaValue, { color: theme.text }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  navBtn: { paddingVertical: 4, paddingHorizontal: 6 },
  navBtnText: { fontSize: 16, fontWeight: "600" },
  navTitle: { fontSize: 17, fontWeight: "700" },
  content: { padding: 16, gap: 14, paddingBottom: 36 },
  errorBox: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
  },
  errorText: { fontSize: 13, fontWeight: "600" },
  heroCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 18,
    gap: 8,
  },
  badgeRow: { flexDirection: "row", gap: 8 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 12, fontWeight: "600" },
  amount: {
    fontSize: 32,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
  merchant: { fontSize: 17, fontWeight: "600" },
  note: { fontSize: 14, lineHeight: 20 },
  metaCard: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 12,
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  metaLabel: { fontSize: 14 },
  metaValue: {
    fontSize: 14,
    fontWeight: "600",
    flexShrink: 1,
    textAlign: "right",
  },
  sectionTitle: { fontSize: 15, fontWeight: "700" },
  groupBlock: { gap: 6 },
  groupHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 4,
  },
  groupTitle: { fontSize: 13, fontWeight: "600" },
  groupSubtotal: {
    fontSize: 13,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  lineRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 12,
  },
  lineLeft: { flex: 1, gap: 2 },
  lineName: { fontSize: 14, fontWeight: "500" },
  lineMeta: { fontSize: 12 },
  lineAmount: {
    fontSize: 14,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  deleteBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 14,
  },
  deleteBtnText: { fontSize: 15, fontWeight: "600" },
});
