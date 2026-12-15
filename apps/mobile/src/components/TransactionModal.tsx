import { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  TAX_SUBCATEGORY,
  centsToDollarInput,
  fmtMoney,
  parseDollarsToCents,
  type TxType,
} from "../core";
import { formatLocalDate } from "../data";
import {
  useCategories,
  useLedgerMutations,
  useNetWorth,
  type FlowItem,
} from "../hooks/useLedgerData";
import { useLedgerContext } from "../hooks/LedgerProvider";
import { useTheme } from "../theme";
import {
  parseDraftLineItems,
  toDraftLineItems,
  type DraftLineItem,
} from "../utils/lineItemDrafts";

interface TransactionModalProps {
  visible: boolean;
  editing: FlowItem | null;
  onClose: () => void;
}

const TYPE_OPTIONS: readonly { value: TxType; label: string }[] = [
  { value: "expense", label: "支出" },
  { value: "income", label: "收入" },
  { value: "transfer", label: "转账" },
];

export function TransactionModal({
  visible,
  editing,
  onClose,
}: TransactionModalProps) {
  const theme = useTheme();
  const { ledger } = useLedgerContext();
  const { data: catData } = useCategories(ledger);
  const { data: netWorthData } = useNetWorth(ledger);
  const { addTx, updateTx } = useLedgerMutations(ledger);

  const [type, setType] = useState<TxType>("expense");
  const [amountText, setAmountText] = useState("");
  const [isRefund, setIsRefund] = useState(false);
  const [category, setCategory] = useState("Groceries");
  const [subcategory, setSubcategory] = useState("");
  const [accountId, setAccountId] = useState<number | null>(null);
  const [toAccountId, setToAccountId] = useState<number | null>(null);
  const [date, setDate] = useState(() => formatLocalDate(new Date()));
  const [time, setTime] = useState("");
  const [merchant, setMerchant] = useState("");
  const [note, setNote] = useState("");
  const [draftItems, setDraftItems] = useState<DraftLineItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const allCategories = catData?.categories ?? [];
  const typeCategories = allCategories.filter((c) => c.type === type);
  const selectedCategoryObj = allCategories.find((c) => c.name === category);
  const availableSubs = selectedCategoryObj?.subcategories ?? [];
  const accounts = netWorthData?.accounts ?? [];

  useEffect(() => {
    if (!visible) return;
    setErrorMsg(null);
    if (editing) {
      setType(editing.type);
      setIsRefund(editing.type === "expense" && editing.amountCents < 0);
      setAmountText(centsToDollarInput(Math.abs(editing.amountCents)));
      setCategory(editing.category);
      setSubcategory(editing.subcategory);
      setAccountId(editing.accountId);
      setToAccountId(editing.toAccountId);
      setDate(editing.date);
      setTime(editing.time ?? "");
      setMerchant(editing.merchant);
      setNote(editing.note);
      setDraftItems(toDraftLineItems(editing.lineItems));
      return;
    }

    setType("expense");
    setIsRefund(false);
    setAmountText("");
    const firstExpense = allCategories.find((c) => c.type === "expense");
    setCategory(firstExpense?.name ?? "Groceries");
    setSubcategory("");
    setAccountId(accounts[0]?.id ?? null);
    setToAccountId(accounts[1]?.id ?? null);
    setDate(formatLocalDate(new Date()));
    setTime("");
    setMerchant("");
    setNote("");
    setDraftItems([]);
  }, [visible, editing]);

  const handleTypeChange = (nextType: TxType) => {
    setType(nextType);
    if (nextType !== "expense") setIsRefund(false);
    const first = allCategories.find((c) => c.type === nextType);
    setCategory(
      first?.name ?? (nextType === "transfer" ? "Internal Transfer" : ""),
    );
    setSubcategory("");
  };

  const parsedTotalCents = (() => {
    const raw = parseDollarsToCents(amountText);
    if (raw === null || raw <= 0) return null;
    return type === "expense" && isRefund ? -raw : raw;
  })();

  const parsedItemsResult = parseDraftLineItems(draftItems);

  const lineItemsMismatch =
    draftItems.length > 0 &&
    parsedTotalCents !== null &&
    (!parsedItemsResult.ok || parsedItemsResult.sum !== parsedTotalCents);

  const handleSave = async () => {
    setErrorMsg(null);
    if (parsedTotalCents === null) {
      setErrorMsg("请输入大于 0 的有效金额（最多两位小数）。");
      return;
    }
    if (!category) {
      setErrorMsg("请选择分类。");
      return;
    }
    if (type === "transfer") {
      if (!toAccountId) {
        setErrorMsg("转账请选择转入账户。");
        return;
      }
      if (accountId === toAccountId) {
        setErrorMsg("转出和转入账户不能相同。");
        return;
      }
    }
    if (draftItems.length > 0) {
      if (!parsedItemsResult.ok) {
        setErrorMsg("请填写每条商品明细的名称与有效金额。");
        return;
      }
      if (parsedItemsResult.sum !== parsedTotalCents) {
        setErrorMsg("明细金额合计必须等于交易总额。");
        return;
      }
    }

    const payload = {
      type,
      amountCents: parsedTotalCents,
      isRefund: type === "expense" ? isRefund : false,
      category,
      subcategory,
      lineItems: parsedItemsResult.items,
      merchant: merchant.trim(),
      note: note.trim(),
      accountId,
      toAccountId: type === "transfer" ? toAccountId : null,
      date: date.trim(),
      time: time.trim() ? time.trim() : null,
    };

    try {
      if (editing) {
        await updateTx.mutateAsync({ id: editing.id, ...payload });
      } else {
        await addTx.mutateAsync(payload);
      }
      onClose();
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : "保存失败，请检查输入。",
      );
    }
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
              取消
            </Text>
          </Pressable>
          <Text style={[styles.navTitle, { color: theme.text }]}>
            {editing ? "编辑账目" : "记一笔"}
          </Text>
          <Pressable
            onPress={handleSave}
            disabled={addTx.isPending || updateTx.isPending}
            style={styles.navBtn}
          >
            <Text style={[styles.navBtnText, { color: theme.accent }]}>
              保存
            </Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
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

          <View style={styles.segmented}>
            {TYPE_OPTIONS.map((opt) => {
              const active = type === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => handleTypeChange(opt.value)}
                  style={[
                    styles.segItem,
                    {
                      backgroundColor: active ? theme.accent : theme.surface,
                      borderColor: active ? theme.accent : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.segText,
                      { color: active ? "#FFFFFF" : theme.text },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              金额（CAD）
            </Text>
            <TextInput
              value={amountText}
              onChangeText={setAmountText}
              placeholder="0.00"
              placeholderTextColor={theme.textMuted}
              keyboardType="decimal-pad"
              style={[styles.amountInput, { color: theme.text }]}
            />
            {type === "expense" && (
              <View style={styles.switchRow}>
                <Text style={[styles.switchLabel, { color: theme.text }]}>
                  这是一笔退款（冲减该分类支出）
                </Text>
                <Switch value={isRefund} onValueChange={setIsRefund} />
              </View>
            )}
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              分类
            </Text>
            <View style={styles.chipWrap}>
              {typeCategories.map((cat) => {
                const active = cat.name === category;
                return (
                  <Pressable
                    key={cat.name}
                    onPress={() => {
                      setCategory(cat.name);
                      setSubcategory("");
                    }}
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
                      style={[
                        styles.chipText,
                        { color: active ? theme.accent : theme.text },
                      ]}
                    >
                      {cat.displayName}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {availableSubs.length > 0 && (
              <>
                <Text
                  style={[
                    styles.label,
                    { color: theme.textSecondary, marginTop: 8 },
                  ]}
                >
                  小类（可选）
                </Text>
                <View style={styles.chipWrap}>
                  {availableSubs.map((sub) => {
                    const active = subcategory === sub;
                    return (
                      <Pressable
                        key={sub}
                        onPress={() => setSubcategory(active ? "" : sub)}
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
                          style={[
                            styles.chipText,
                            { color: active ? theme.accent : theme.text },
                          ]}
                        >
                          {sub}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            )}
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.label, { color: theme.textSecondary }]}>
              商户与备注
            </Text>
            <TextInput
              value={merchant}
              onChangeText={setMerchant}
              placeholder="商户名称（例如：丰泰超市）"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                { color: theme.text, borderColor: theme.border },
              ]}
            />
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="备注（可选）"
              placeholderTextColor={theme.textMuted}
              style={[
                styles.input,
                { color: theme.text, borderColor: theme.border },
              ]}
            />
            <View style={styles.twoCol}>
              <TextInput
                value={date}
                onChangeText={setDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.input,
                  styles.halfInput,
                  { color: theme.text, borderColor: theme.border },
                ]}
              />
              <TextInput
                value={time}
                onChangeText={setTime}
                placeholder="HH:MM（可选）"
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.input,
                  styles.halfInput,
                  { color: theme.text, borderColor: theme.border },
                ]}
              />
            </View>
          </View>

          {accounts.length > 0 && (
            <View
              style={[
                styles.card,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.label, { color: theme.textSecondary }]}>
                {type === "transfer" ? "转出账户" : "账户（可选）"}
              </Text>
              <View style={styles.chipWrap}>
                {accounts.map((acc) => {
                  const active = accountId === acc.id;
                  return (
                    <Pressable
                      key={acc.id}
                      onPress={() => setAccountId(active ? null : acc.id)}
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
                        style={[
                          styles.chipText,
                          { color: active ? theme.accent : theme.text },
                        ]}
                      >
                        {acc.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {type === "transfer" && (
                <>
                  <Text
                    style={[
                      styles.label,
                      { color: theme.textSecondary, marginTop: 8 },
                    ]}
                  >
                    转入账户
                  </Text>
                  <View style={styles.chipWrap}>
                    {accounts.map((acc) => {
                      const active = toAccountId === acc.id;
                      return (
                        <Pressable
                          key={acc.id}
                          onPress={() => setToAccountId(acc.id)}
                          style={[
                            styles.chip,
                            {
                              backgroundColor: active
                                ? theme.accentSoft
                                : theme.surfaceSubtle,
                              borderColor: active
                                ? theme.accent
                                : "transparent",
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.chipText,
                              { color: active ? theme.accent : theme.text },
                            ]}
                          >
                            {acc.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              )}
            </View>
          )}

          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <View style={styles.sectionHeader}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>
                逐件明细（可选）
              </Text>
              <Pressable
                onPress={() =>
                  setDraftItems((prev) => [
                    ...prev,
                    {
                      name: "",
                      subcategory: availableSubs[0] ?? "",
                      amountText: "",
                    },
                  ])
                }
              >
                <Text style={[styles.addLink, { color: theme.accent }]}>
                  + 添加一行
                </Text>
              </Pressable>
            </View>

            {draftItems.map((draft, idx) => (
              <View
                key={idx}
                style={[styles.lineDraft, { borderTopColor: theme.border }]}
              >
                <View style={styles.lineDraftRow}>
                  <TextInput
                    value={draft.name}
                    onChangeText={(val) =>
                      setDraftItems((prev) =>
                        prev.map((d, i) => (i === idx ? { ...d, name: val } : d)),
                      )
                    }
                    placeholder="商品名或税费"
                    placeholderTextColor={theme.textMuted}
                    style={[
                      styles.input,
                      { flex: 2, color: theme.text, borderColor: theme.border },
                    ]}
                  />
                  <TextInput
                    value={draft.amountText}
                    onChangeText={(val) =>
                      setDraftItems((prev) =>
                        prev.map((d, i) =>
                          i === idx ? { ...d, amountText: val } : d,
                        ),
                      )
                    }
                    placeholder="金额"
                    placeholderTextColor={theme.textMuted}
                    keyboardType="numbers-and-punctuation"
                    style={[
                      styles.input,
                      { flex: 1, color: theme.text, borderColor: theme.border },
                    ]}
                  />
                  <Pressable
                    onPress={() =>
                      setDraftItems((prev) => prev.filter((_, i) => i !== idx))
                    }
                    style={styles.removeBtn}
                  >
                    <Ionicons
                      name="close-circle"
                      size={20}
                      color={theme.textMuted}
                    />
                  </Pressable>
                </View>

                <View style={styles.chipWrap}>
                  {[...availableSubs, TAX_SUBCATEGORY].map((sub) => {
                    const active = draft.subcategory === sub;
                    return (
                      <Pressable
                        key={sub}
                        onPress={() =>
                          setDraftItems((prev) =>
                            prev.map((d, i) =>
                              i === idx
                                ? { ...d, subcategory: active ? "" : sub }
                                : d,
                            ),
                          )
                        }
                        style={[
                          styles.miniChip,
                          {
                            backgroundColor: active
                              ? theme.accentSoft
                              : theme.surfaceSubtle,
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            color: active ? theme.accent : theme.textSecondary,
                          }}
                        >
                          {sub}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}

            {draftItems.length > 0 && parsedTotalCents !== null && (
              <Text
                style={[
                  styles.sumCheck,
                  {
                    color: lineItemsMismatch ? theme.danger : theme.success,
                  },
                ]}
              >
                {parsedItemsResult.ok
                  ? `明细合计 ${fmtMoney(parsedItemsResult.sum)} / 总额 ${fmtMoney(parsedTotalCents)}`
                  : "存在未填写完整的明细"}
              </Text>
            )}
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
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
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  errorBox: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
  },
  errorText: { fontSize: 13, fontWeight: "600" },
  segmented: { flexDirection: "row", gap: 8 },
  segItem: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  segText: { fontSize: 14, fontWeight: "600" },
  card: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 10,
  },
  label: { fontSize: 13, fontWeight: "600" },
  amountInput: {
    fontSize: 28,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
    paddingVertical: 4,
  },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 6,
  },
  switchLabel: { fontSize: 14 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  chipText: { fontSize: 13, fontWeight: "500" },
  miniChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  twoCol: { flexDirection: "row", gap: 10 },
  halfInput: { flex: 1 },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  addLink: { fontSize: 14, fontWeight: "600" },
  lineDraft: {
    gap: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  lineDraftRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  removeBtn: { padding: 4 },
  sumCheck: { fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] },
});
