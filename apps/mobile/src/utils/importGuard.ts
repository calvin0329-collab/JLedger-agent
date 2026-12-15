import {
  importLedgerJson,
  validateLedgerExport,
  type LedgerDb,
  type LedgerExportV1,
} from "../data";

export interface ImportSummary {
  exportedAt: string;
  accountsCount: number;
  transactionsCount: number;
  budgetsCount: number;
  categoriesCount: number;
  attachmentMode: "metadata_only";
}

export type ImportPreview =
  | {
      ok: true;
      validated: LedgerExportV1;
      summary: ImportSummary;
    }
  | {
      ok: false;
      errorMessage: string;
    };

export type ImportFlowPhase =
  | "idle"
  | "picking"
  | "ready"
  | "error"
  | "importing";

export interface ImportFlowState {
  phase: ImportFlowPhase;
  preview: ImportPreview | null;
  errorMessage: string | null;
}

export const INITIAL_IMPORT_FLOW_STATE: ImportFlowState = {
  phase: "idle",
  preview: null,
  errorMessage: null,
};

/**
 * Clears any previous backup preview before opening the file picker so a
 * canceled or failed pick can never fall back to an older backup.
 */
export function beginImportPick(): ImportFlowState {
  return {
    phase: "picking",
    preview: null,
    errorMessage: null,
  };
}

export function finishImportPick(
  picked: { text: string } | null,
): ImportFlowState {
  if (!picked) {
    return INITIAL_IMPORT_FLOW_STATE;
  }
  const preview = prepareImportPreview(picked.text);
  if (preview.ok) {
    return {
      phase: "ready",
      preview,
      errorMessage: null,
    };
  }
  return {
    phase: "error",
    preview: null,
    errorMessage: preview.errorMessage,
  };
}

export function failImportPick(error: unknown): ImportFlowState {
  const detail = error instanceof Error ? error.message : String(error);
  return {
    phase: "error",
    preview: null,
    errorMessage: `读取备份文件失败，未修改现有账本。（${detail}）`,
  };
}

export function beginImportApply(state: ImportFlowState): ImportFlowState {
  if (!canConfirmImport(state)) {
    throw new Error("当前没有可确认的备份文件。");
  }
  return {
    ...state,
    phase: "importing",
    errorMessage: null,
  };
}

export function dismissImportFlow(): ImportFlowState {
  return INITIAL_IMPORT_FLOW_STATE;
}

export function isImportFlowBusy(
  state: ImportFlowState,
  mutationPending: boolean,
): boolean {
  return (
    state.phase === "picking" || state.phase === "importing" || mutationPending
  );
}

export function canConfirmImport(
  state: ImportFlowState,
  mutationPending = false,
): boolean {
  return (
    !isImportFlowBusy(state, mutationPending) &&
    state.phase === "ready" &&
    state.preview?.ok === true
  );
}

/**
 * Validates a backup JSON string before touching the database and produces
 * either a structured summary for explicit confirmation or a Chinese error.
 */
export function prepareImportPreview(rawJson: string): ImportPreview {
  try {
    const validated = validateLedgerExport(rawJson);
    return {
      ok: true,
      validated,
      summary: {
        exportedAt: validated.exportedAt,
        accountsCount: validated.tables.accounts.length,
        transactionsCount: validated.tables.transactions.length,
        budgetsCount: validated.tables.budgets.length,
        categoriesCount: validated.tables.categories.length,
        attachmentMode: validated.attachmentMode,
      },
    };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      errorMessage: `备份文件格式无效或版本不受支持，未修改现有账本。（${detail}）`,
    };
  }
}

/**
 * Executes destructive full-ledger replacement ONLY after explicit confirmation.
 */
export function executeConfirmedReplaceImport(
  ledger: LedgerDb,
  preview: ImportPreview,
  confirmed: boolean,
): { ok: true; counts: Record<string, number> } {
  if (!confirmed) {
    throw new Error("未确认覆盖导入，已取消操作。");
  }
  if (!preview.ok) {
    throw new Error(preview.errorMessage);
  }
  return importLedgerJson(ledger, preview.validated);
}
