import { TabScreenShell } from "../../src/components/TabScreenShell";

export default function InboxScreen() {
  return (
    <TabScreenShell
      title="收件箱"
      subtitle="待确认记录不计入统计，放行后才入账"
      icon="file-tray-outline"
      emptyTitle="暂无待确认账目"
      emptyHint="新记账或识别出的账单会先停在这里，确认无误后再入账。"
    />
  );
}
