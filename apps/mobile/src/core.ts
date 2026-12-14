import { fmtMoney } from "../../../packages/core/src";

export { fmtMoney };

export function getEmptyMonthlySpend(): string {
  return fmtMoney(0);
}
