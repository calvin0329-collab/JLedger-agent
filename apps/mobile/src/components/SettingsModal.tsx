import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import {
  exportTransactionsCsv,
  formatLocalDate,
  serializeLedgerJson,
} from "../data";
import {
  useCategories,
  useLedgerMutations,
  type CategoryItem,
} from "../hooks/useLedgerData";
import { useLedgerContext } from "../hooks/LedgerProvider";
import { useTheme } from "../theme";
import {
  INITIAL_IMPORT_FLOW_STATE,
  beginImportApply,
  beginImportPick,
  canConfirmImport,
  dismissImportFlow,
  failImportPick,
  finishImportPick,
  isImportFlowBusy,
  type ImportFlowState,
} from "../utils/importGuard";
import { pickJsonTextFile, shareTextFile } from "../utils/nativeFiles";

interface SettingsModalProps {
  visible: boolean;
  onClose: () => void;
}

export function SettingsModal({ visible, onClose }: SettingsModalProps) {
  const theme = useTheme();
  const { ledger, smokeTestPassed } = useLedgerContext();
  const { data: catData } = useCategories(ledger);
  const {
    createCategory,
    renameCategory,
    deleteCategory,
    createSubcategory,
    deleteSubcategory,
    confirmReplaceImport,
  } = useLedgerMutations(ledger);

  const [importFlow, setImportFlow] = useState<ImportFlowState>(
    INITIAL_IMPORT_FLOW_STATE,
  );
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [newCatName, setNewCatName] = useState("");
  const [newCatType, setNewCatType] = useState<"expense" | "income">("expense");
  const [editingCat, setEditingCat] = useState<CategoryItem | null>(null);
  const [renameText, setRenameText] = useState("");
  const [newSubText, setNewSubText] = useState("");
  const importSessionRef = useRef(0);

  useEffect(() => {
    if (!visible) {
      importSessionRef.current += 1;
      setImportFlow(dismissImportFlow());
      setStatusMessage(null);
      setEditingCat(null);
    }
  }, [visible]);

  const handleClose = () => {
    importSessionRef.current += 1;
    setImportFlow(dismissImportFlow());
    setStatusMessage(null);
    setEditingCat(null);
    onClose();
  };

  const categories = (catData?.categories ?? []).filter(
    (c) => c.type !== "transfer",
  );
  const importBusy = isImportFlowBusy(
    importFlow,
    confirmReplaceImport.isPending,
  );

  const handleExportJson = async () => {
    if (!ledger) return;
    setStatusMessage(null);
    try {
      const json = serializeLedgerJson(ledger, { pretty: true });
      const dateStr = formatLocalDate(new Date());
      await shareTextFile(
        `jledger-backup-${dateStr}.json`,
        json,
        "application/json",
      );
      setStatusMessage("完整 JSON 备份已生成。");
    } catch (error) {
      setStatusMessage(
        error instanceof Error ? error.message : "导出 JSON 失败。",
      );
    }
  };

  const handleExportCsv = async () => {
    if (!ledger) return;
    setStatusMessage(null);
    try {
      const csv = exportTransactionsCsv(ledger);
      const dateStr = formatLocalDate(new Date());
      await shareTextFile(`jledger-flow-${dateStr}.csv`, csv, "text/csv");
      setStatusMessage("流水 CSV 表格已生成。");
    } catch (error) {
      setStatusMessage(
        error instanceof Error ? error.message : "导出 CSV 失败。",
      );
    }
  };

  const handlePickBackup = async () => {
    if (importBusy) return;
    const seq = ++importSessionRef.current;
    setStatusMessage(null);
    setImportFlow(beginImportPick());
    try {
      const picked = await pickJsonTextFile();
      if (seq !== importSessionRef.current) return;
      setImportFlow(finishImportPick(picked));
    } catch (error) {
      if (seq !== importSessionRef.current) return;
      setImportFlow(failImportPick(error));
    }
  };

  const handleConfirmReplaceImport = async () => {
    if (
      !canConfirmImport(importFlow, confirmReplaceImport.isPending) ||
      !importFlow.preview?.ok
    ) {
      return;
    }
    const seq = ++importSessionRef.current;
    const previewToApply = importFlow.preview;
    setImportFlow((prev) => beginImportApply(prev));
    try {
      const result = await confirmReplaceImport.mutateAsync({
        preview: previewToApply,
        confirmed: true,
      });
      if (seq !== importSessionRef.current) return;
      setImportFlow(dismissImportFlow());
      setStatusMessage(
        `已恢复备份：账户 ${result.counts.accounts ?? 0} 个，流水 ${result.counts.transactions ?? 0} 笔。`,
      );
    } catch (error) {
      if (seq !== importSessionRef.current) return;
      setImportFlow(dismissImportFlow());
      setStatusMessage(
        error instanceof Error ? error.message : "覆盖导入失败，原账本未改动。",
      );
    }
  };

  const handleCreateCategory = async () => {
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    try {
      await createCategory.mutateAsync({ name: trimmed, type: newCatType });
      setNewCatName("");
      setStatusMessage(`已新增分类「${trimmed}」。`);
    } catch (error) {
      setStatusMessage(
        error instanceof Error ? error.message : "新增分类失败。",
      );
    }
  };

  const handleRenameSave = async () => {
    if (!editingCat || !renameText.trim()) return;
    try {
      await renameCategory.mutateAsync({
        category: editingCat.name,
        displayName: renameText.trim(),
      });
      setEditingCat(null);
      setRenameText("");
    } catch (error) {
      setStatusMessage(error instanceof Error ? error.message : "改名失败。");
    }
  };

  const handleDeleteCat = (cat: CategoryItem) => {
    Alert.alert(
      "删除分类",
      `确定删除「${cat.displayName}」吗？名下账目将移至默认兜底分类。`,
      [
        { text: "取消", style: "cancel" },
        {
          text: "删除",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteCategory.mutateAsync({ category: cat.name });
              setEditingCat(null);
            } catch (error) {
              setStatusMessage(
                error instanceof Error ? error.message : "删除失败。",
              );
            }
          },
        },
      ],
    );
  };

  const handleAddSub = async () => {
    if (!editingCat || !newSubText.trim()) return;
    try {
      await createSubcategory.mutateAsync({
        category: editingCat.name,
        name: newSubText.trim(),
      });
      setNewSubText("");
    } catch (error) {
      setStatusMessage(
        error instanceof Error ? error.message : "新增小类失败。",
      );
    }
  };

  const handleDeleteSub = async (categoryName: string, subName: string) => {
    try {
      await deleteSubcategory.mutateAsync({
        category: categoryName,
        name: subName,
      });
    } catch (error) {
      setStatusMessage(
        error instanceof Error ? error.message : "删除小类失败。",
      );
    }
  };

  const currentEditing = editingCat
    ? categories.find((c) => c.name === editingCat.name) ?? editingCat
    : null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
    >
      <SafeAreaView
        edges={["top", "bottom", "left", "right"]}
        style={[styles.container, { backgroundColor: theme.bg }]}
      >
        <View style={[styles.navBar, { borderBottomColor: theme.border }]}>
          <View style={styles.navSide} />
          <Text style={[styles.navTitle, { color: theme.text }]}>
            设置与数据
          </Text>
          <Pressable onPress={handleClose} style={styles.navBtn}>
            <Text style={[styles.navBtnText, { color: theme.accent }]}>
              完成
            </Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              本地数据备份
            </Text>
            <Text style={[styles.hint, { color: theme.textSecondary }]}>
              所有账本数据仅保存在手机本地，建议定期导出 JSON 备份。
              {smokeTestPassed ? "（本地 SQLite 事务与外键保护正常）" : ""}
            </Text>

            {statusMessage ? (
              <View
                style={[styles.notice, { backgroundColor: theme.accentSoft }]}
              >
                <Text style={[styles.noticeText, { color: theme.accent }]}>
                  {statusMessage}
                </Text>
              </View>
            ) : null}

            <Pressable
              onPress={handleExportJson}
              style={[styles.actionBtn, { backgroundColor: theme.accent }]}
            >
              <Ionicons name="download-outline" size={18} color="#FFFFFF" />
              <Text style={styles.actionBtnText}>导出完整备份（JSON）</Text>
            </Pressable>

            <Pressable
              onPress={handleExportCsv}
              style={[
                styles.secondaryBtn,
                {
                  backgroundColor: theme.surfaceSubtle,
                  borderColor: theme.border,
                },
              ]}
            >
              <Ionicons
                name="document-text-outline"
                size={18}
                color={theme.text}
              />
              <Text style={[styles.secondaryBtnText, { color: theme.text }]}>
                导出流水表格（CSV）
              </Text>
            </Pressable>

            <Pressable
              onPress={handlePickBackup}
              disabled={importBusy}
              style={[
                styles.secondaryBtn,
                {
                  backgroundColor: theme.surfaceSubtle,
                  borderColor: theme.border,
                  opacity: importBusy ? 0.6 : 1,
                },
              ]}
            >
              <Ionicons
                name="cloud-upload-outline"
                size={18}
                color={theme.text}
              />
              <Text style={[styles.secondaryBtnText, { color: theme.text }]}>
                {confirmReplaceImport.isPending ||
                importFlow.phase === "importing"
                  ? "正在覆盖导入…"
                  : importFlow.phase === "picking"
                    ? "正在读取备份文件…"
                    : "导入备份（覆盖本地账本）"}
              </Text>
            </Pressable>

            {importFlow.phase === "ready" && importFlow.preview?.ok && (
              <View
                style={[
                  styles.confirmCard,
                  {
                    backgroundColor: theme.dangerSoft,
                    borderColor: theme.danger,
                  },
                ]}
              >
                <Text style={[styles.confirmTitle, { color: theme.danger }]}>
                  确认覆盖本地全部账本数据？
                </Text>
                <Text style={[styles.confirmDetail, { color: theme.text }]}>
                  导出时间：
                  {importFlow.preview.summary.exportedAt
                    .slice(0, 19)
                    .replace("T", " ")}
                  {"\n"}账户：{importFlow.preview.summary.accountsCount} 个 ·
                  流水：{importFlow.preview.summary.transactionsCount} 笔 ·
                  预算：{importFlow.preview.summary.budgetsCount} 项 · 分类：
                  {importFlow.preview.summary.categoriesCount} 个
                  {"\n"}
                  说明：覆盖导入会清空本机现有全部账目并替换为此备份，且仅含附件元数据。
                </Text>
                <View style={styles.confirmRow}>
                  <Pressable
                    onPress={() => setImportFlow(dismissImportFlow())}
                    style={[
                      styles.confirmCancel,
                      { backgroundColor: theme.surface },
                    ]}
                  >
                    <Text style={{ color: theme.text, fontWeight: "600" }}>
                      取消
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={handleConfirmReplaceImport}
                    disabled={
                      !canConfirmImport(
                        importFlow,
                        confirmReplaceImport.isPending,
                      )
                    }
                    style={[
                      styles.confirmDanger,
                      { backgroundColor: theme.danger },
                    ]}
                  >
                    <Text style={{ color: "#FFFFFF", fontWeight: "700" }}>
                      确认覆盖导入
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}

            {importFlow.phase === "error" && importFlow.errorMessage && (
              <View
                style={[
                  styles.confirmCard,
                  {
                    backgroundColor: theme.dangerSoft,
                    borderColor: theme.danger,
                  },
                ]}
              >
                <Text style={[styles.confirmTitle, { color: theme.danger }]}>
                  备份校验未通过
                </Text>
                <Text style={[styles.confirmDetail, { color: theme.text }]}>
                  {importFlow.errorMessage}
                </Text>
                <Pressable
                  onPress={() => setImportFlow(dismissImportFlow())}
                  style={[
                    styles.confirmCancel,
                    { backgroundColor: theme.surface },
                  ]}
                >
                  <Text style={{ color: theme.text, fontWeight: "600" }}>
                    知道了
                  </Text>
                </Pressable>
              </View>
            )}
          </View>

          <View
            style={[
              styles.card,
              { backgroundColor: theme.surface, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: theme.text }]}>
              分类管理
            </Text>

            <View style={styles.newCatRow}>
              <TextInput
                value={newCatName}
                onChangeText={setNewCatName}
                placeholder="新分类名称"
                placeholderTextColor={theme.textMuted}
                style={[
                  styles.input,
                  { flex: 1, color: theme.text, borderColor: theme.border },
                ]}
              />
              <Pressable
                onPress={() =>
                  setNewCatType((prev) =>
                    prev === "expense" ? "income" : "expense",
                  )
                }
                style={[
                  styles.typeTag,
                  { backgroundColor: theme.surfaceSubtle },
                ]}
              >
                <Text style={{ color: theme.text, fontSize: 13 }}>
                  {newCatType === "expense" ? "支出" : "收入"}
                </Text>
              </Pressable>
              <Pressable
                onPress={handleCreateCategory}
                style={[styles.addBtn, { backgroundColor: theme.accent }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "600" }}>添加</Text>
              </Pressable>
            </View>

            {currentEditing && (
              <View
                style={[
                  styles.editorCard,
                  {
                    backgroundColor: theme.surfaceSubtle,
                    borderColor: theme.border,
                  },
                ]}
              >
                <View style={styles.editorHeader}>
                  <Text style={[styles.editorTitle, { color: theme.text }]}>
                    编辑「{currentEditing.displayName}」
                  </Text>
                  <Pressable onPress={() => setEditingCat(null)}>
                    <Text style={{ color: theme.textSecondary, fontSize: 13 }}>
                      收起
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.newCatRow}>
                  <TextInput
                    value={renameText}
                    onChangeText={setRenameText}
                    placeholder="显示名称"
                    placeholderTextColor={theme.textMuted}
                    style={[
                      styles.input,
                      {
                        flex: 1,
                        backgroundColor: theme.surface,
                        color: theme.text,
                        borderColor: theme.border,
                      },
                    ]}
                  />
                  <Pressable
                    onPress={handleRenameSave}
                    style={[styles.addBtn, { backgroundColor: theme.accent }]}
                  >
                    <Text style={{ color: "#FFFFFF", fontWeight: "600" }}>
                      改名
                    </Text>
                  </Pressable>
                </View>

                <View style={styles.newCatRow}>
                  <TextInput
                    value={newSubText}
                    onChangeText={setNewSubText}
                    placeholder="新增小类名称"
                    placeholderTextColor={theme.textMuted}
                    style={[
                      styles.input,
                      {
                        flex: 1,
                        backgroundColor: theme.surface,
                        color: theme.text,
                        borderColor: theme.border,
                      },
                    ]}
                  />
                  <Pressable
                    onPress={handleAddSub}
                    style={[styles.addBtn, { backgroundColor: theme.accent }]}
                  >
                    <Text style={{ color: "#FFFFFF", fontWeight: "600" }}>
                      加小类
                    </Text>
                  </Pressable>
                </View>

                {currentEditing.subcategories.length > 0 && (
                  <View style={styles.subWrap}>
                    {currentEditing.subcategories.map((sub) => (
                      <Pressable
                        key={sub}
                        onPress={() =>
                          handleDeleteSub(currentEditing.name, sub)
                        }
                        style={[
                          styles.subPill,
                          { backgroundColor: theme.surface },
                        ]}
                      >
                        <Text style={{ color: theme.text, fontSize: 12 }}>
                          {sub} ×
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}

                {!currentEditing.isSystem && (
                  <Pressable
                    onPress={() => handleDeleteCat(currentEditing)}
                    style={styles.deleteCatLink}
                  >
                    <Text
                      style={{
                        color: theme.danger,
                        fontSize: 13,
                        fontWeight: "600",
                      }}
                    >
                      删除此自定义分类
                    </Text>
                  </Pressable>
                )}
              </View>
            )}

            {categories.map((cat) => (
              <Pressable
                key={cat.name}
                onPress={() => {
                  setEditingCat(cat);
                  setRenameText(cat.displayName);
                }}
                style={[styles.catRow, { borderTopColor: theme.border }]}
              >
                <View style={styles.catLeft}>
                  <View style={[styles.dot, { backgroundColor: cat.color }]} />
                  <Text style={[styles.catName, { color: theme.text }]}>
                    {cat.displayName}
                  </Text>
                </View>
                <Text style={[styles.catType, { color: theme.textMuted }]}>
                  {cat.type === "income" ? "收入" : "支出"}
                </Text>
              </Pressable>
            ))}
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
  navSide: { width: 40 },
  navBtn: { paddingVertical: 4, paddingHorizontal: 6 },
  navBtnText: { fontSize: 16, fontWeight: "600" },
  navTitle: { fontSize: 17, fontWeight: "700" },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  card: {
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 16,
    gap: 10,
  },
  sectionTitle: { fontSize: 16, fontWeight: "700" },
  hint: { fontSize: 13, lineHeight: 19 },
  notice: { borderRadius: 10, padding: 10 },
  noticeText: { fontSize: 13, fontWeight: "600" },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    paddingVertical: 13,
  },
  actionBtnText: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 12,
  },
  secondaryBtnText: { fontSize: 14, fontWeight: "600" },
  confirmCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    gap: 10,
    marginTop: 4,
  },
  confirmTitle: { fontSize: 15, fontWeight: "700" },
  confirmDetail: { fontSize: 13, lineHeight: 19 },
  confirmRow: { flexDirection: "row", gap: 10 },
  confirmCancel: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 11,
    borderRadius: 10,
  },
  confirmDanger: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 11,
    borderRadius: 10,
  },
  newCatRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
  },
  typeTag: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  addBtn: { borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  editorCard: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 10,
  },
  editorHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  editorTitle: { fontSize: 14, fontWeight: "700" },
  subWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  subPill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  deleteCatLink: { alignSelf: "flex-start", paddingVertical: 4 },
  catRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  catLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  catName: { fontSize: 15, fontWeight: "500" },
  catType: { fontSize: 12 },
});
