import { fmtMoney } from "../../../packages/core/src";

export {
  ACCOUNT_KINDS,
  ACCOUNT_KIND_LABELS,
  TAX_SUBCATEGORY,
  TX_TYPES,
  budgetBarColor,
  categoryLabel,
  categoryMeta,
  centsToDollarInput,
  dayHeading,
  daysRemainingExcludingToday,
  fmtMoney,
  groupLineItems,
  isBudgetPaidOff,
  isCurrentMonth,
  isFixedBudgetCategory,
  lineItemMeta,
  monthTitle,
  parseDollarsToCents,
  parseSignedDollarsToCents,
  shiftMonth,
  splitLabel,
  type AccountKind,
  type LineItem,
  type LineItemGroup,
  type TxType,
} from "../../../packages/core/src";

export function getEmptyMonthlySpend(): string {
  return fmtMoney(0);
}
