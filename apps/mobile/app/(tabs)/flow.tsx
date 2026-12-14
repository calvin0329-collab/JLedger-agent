import { TabScreenShell } from "../../src/components/TabScreenShell";

export default function FlowScreen() {
  return (
    <TabScreenShell
      title="流水"
      subtitle="已入账的每一笔收支与明细"
      icon="list-outline"
      emptyTitle="暂无已入账流水"
      emptyHint="在收件箱确认放行后，账目会按日期排列在这里。"
    />
  );
}
