import { TabScreenShell } from "../../src/components/TabScreenShell";

export default function NetWorthScreen() {
  return (
    <TabScreenShell
      title="净值"
      subtitle="本地汇总资产与负债账户"
      icon="bar-chart-outline"
      emptyTitle="尚未添加账户"
      emptyHint="添加现金、投资、信用卡或负债账户后，这里会显示净值变化。"
    />
  );
}
