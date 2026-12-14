import { TabScreenShell } from "../../src/components/TabScreenShell";

export default function BudgetScreen() {
  return (
    <TabScreenShell
      title="预算"
      subtitle="按月跟踪各类别支出进度"
      icon="wallet-outline"
      emptyTitle="尚未设置预算"
      emptyHint="添加分类月度预算后，这里会显示已用进度与剩余额度。"
    />
  );
}
