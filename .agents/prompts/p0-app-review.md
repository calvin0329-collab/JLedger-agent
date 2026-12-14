You are codex:astra (gpt-6.3-astra/medium), the independent cross-family reviewer for task p0-app, review 1. You are READ-ONLY: do not modify files or run shell commands, Git or tests.

Spec: docs/ios-plan.md P0, inline below. Changed files: apps/mobile/ app, src, tests, app.json, package.json, tsconfig.json, metro.config.js, .gitignore, bun.lock (generated and independently installed, lock contents excluded).

Scope: Expo iOS dev client, isolated dependencies, five empty Chinese tabs 总览 收件箱 流水 预算 净值, import core fmtMoney from packages/core/src, no fake balances. No backend or feature work. Use only this prompt. No tools.
- Review 1: the full change for this task.
- Review 2+: ONLY the FAIL items from the previous review and the lines changed to fix them. Do not raise new minor issues outside that scope.

## Coordinator already verified (do not redo)
Coordinator independently verified isolated mobile typecheck, 10 tests 71 assertions against original fmtMoney via temporary core API, frozen install and expo install --check. Real core replacement and Metro bundling are separate integration checks. iOS Simulator is an external gate.

## Diff
diff --git a/apps/mobile/.gitignore b/apps/mobile/.gitignore
new file mode 100644
index 0000000..df57fd5
--- /dev/null
+++ b/apps/mobile/.gitignore
@@ -0,0 +1,8 @@
+node_modules/
+.expo/
+ios/
+android/
+dist/
+web-build/
+*.tsbuildinfo
+expo-env.d.ts
diff --git a/apps/mobile/app.json b/apps/mobile/app.json
new file mode 100644
index 0000000..e25befb
--- /dev/null
+++ b/apps/mobile/app.json
@@ -0,0 +1,18 @@
+{
+  "expo": {
+    "name": "JLedger",
+    "slug": "jledger",
+    "version": "0.1.0",
+    "orientation": "portrait",
+    "scheme": "jledger",
+    "userInterfaceStyle": "automatic",
+    "ios": {
+      "supportsTablet": false,
+      "bundleIdentifier": "com.jledger.app"
+    },
+    "plugins": ["expo-router"],
+    "experiments": {
+      "typedRoutes": true
+    }
+  }
+}
diff --git a/apps/mobile/app/(tabs)/_layout.tsx b/apps/mobile/app/(tabs)/_layout.tsx
new file mode 100644
index 0000000..4a370c9
--- /dev/null
+++ b/apps/mobile/app/(tabs)/_layout.tsx
@@ -0,0 +1,51 @@
+import { StyleSheet } from "react-native";
+import { Tabs } from "expo-router";
+import { Ionicons } from "@expo/vector-icons";
+import { TABS } from "../../src/navigation";
+import { useTheme } from "../../src/theme";
+
+export default function TabsLayout() {
+  const theme = useTheme();
+
+  return (
+    <Tabs
+      screenOptions={{
+        headerShown: false,
+        tabBarActiveTintColor: theme.accent,
+        tabBarInactiveTintColor: theme.tabBarInactive,
+        tabBarStyle: {
+          backgroundColor: theme.tabBarBg,
+          borderTopColor: theme.border,
+          borderTopWidth: StyleSheet.hairlineWidth,
+        },
+        tabBarLabelStyle: {
+          fontSize: 11,
+          fontWeight: "500",
+        },
+      }}
+    >
+      {TABS.map((tab) => (
+        <Tabs.Screen
+          key={tab.name}
+          name={tab.name}
+          options={{
+            title: tab.title,
+            tabBarIcon: ({ color, focused, size }) => (
+              <Ionicons
+                name={focused ? tab.activeIcon : tab.icon}
+                size={size}
+                color={
+                  typeof color === "string"
+                    ? color
+                    : focused
+                      ? theme.accent
+                      : theme.tabBarInactive
+                }
+              />
+            ),
+          }}
+        />
+      ))}
+    </Tabs>
+  );
+}
diff --git a/apps/mobile/app/(tabs)/budget.tsx b/apps/mobile/app/(tabs)/budget.tsx
new file mode 100644
index 0000000..c74cc90
--- /dev/null
+++ b/apps/mobile/app/(tabs)/budget.tsx
@@ -0,0 +1,13 @@
+import { TabScreenShell } from "../../src/components/TabScreenShell";
+
+export default function BudgetScreen() {
+  return (
+    <TabScreenShell
+      title="预算"
+      subtitle="按月跟踪各类别支出进度"
+      icon="wallet-outline"
+      emptyTitle="尚未设置预算"
+      emptyHint="添加分类月度预算后，这里会显示已用进度与剩余额度。"
+    />
+  );
+}
diff --git a/apps/mobile/app/(tabs)/flow.tsx b/apps/mobile/app/(tabs)/flow.tsx
new file mode 100644
index 0000000..6fa6e5a
--- /dev/null
+++ b/apps/mobile/app/(tabs)/flow.tsx
@@ -0,0 +1,13 @@
+import { TabScreenShell } from "../../src/components/TabScreenShell";
+
+export default function FlowScreen() {
+  return (
+    <TabScreenShell
+      title="流水"
+      subtitle="已入账的每一笔收支与明细"
+      icon="list-outline"
+      emptyTitle="暂无已入账流水"
+      emptyHint="在收件箱确认放行后，账目会按日期排列在这里。"
+    />
+  );
+}
diff --git a/apps/mobile/app/(tabs)/inbox.tsx b/apps/mobile/app/(tabs)/inbox.tsx
new file mode 100644
index 0000000..52bacc3
--- /dev/null
+++ b/apps/mobile/app/(tabs)/inbox.tsx
@@ -0,0 +1,13 @@
+import { TabScreenShell } from "../../src/components/TabScreenShell";
+
+export default function InboxScreen() {
+  return (
+    <TabScreenShell
+      title="收件箱"
+      subtitle="待确认记录不计入统计，放行后才入账"
+      icon="file-tray-outline"
+      emptyTitle="暂无待确认账目"
+      emptyHint="新记账或识别出的账单会先停在这里，确认无误后再入账。"
+    />
+  );
+}
diff --git a/apps/mobile/app/(tabs)/networth.tsx b/apps/mobile/app/(tabs)/networth.tsx
new file mode 100644
index 0000000..86871fd
--- /dev/null
+++ b/apps/mobile/app/(tabs)/networth.tsx
@@ -0,0 +1,13 @@
+import { TabScreenShell } from "../../src/components/TabScreenShell";
+
+export default function NetWorthScreen() {
+  return (
+    <TabScreenShell
+      title="净值"
+      subtitle="本地汇总资产与负债账户"
+      icon="bar-chart-outline"
+      emptyTitle="尚未添加账户"
+      emptyHint="添加现金、投资、信用卡或负债账户后，这里会显示净值变化。"
+    />
+  );
+}
diff --git a/apps/mobile/app/(tabs)/overview.tsx b/apps/mobile/app/(tabs)/overview.tsx
new file mode 100644
index 0000000..cde2449
--- /dev/null
+++ b/apps/mobile/app/(tabs)/overview.tsx
@@ -0,0 +1,57 @@
+import { StyleSheet, Text, View } from "react-native";
+import { TabScreenShell } from "../../src/components/TabScreenShell";
+import { getEmptyMonthlySpend } from "../../src/core";
+import { useTheme } from "../../src/theme";
+
+export default function OverviewScreen() {
+  const theme = useTheme();
+  const monthlySpend = getEmptyMonthlySpend();
+
+  return (
+    <TabScreenShell
+      title="总览"
+      subtitle="只统计你已确认入账的收支（CAD）"
+      icon="pie-chart-outline"
+      emptyTitle="本月还没有已入账支出"
+      emptyHint="放行收件箱里的账目后，这里会汇总本月支出和分类占比。"
+      summary={
+        <View
+          style={[
+            styles.summaryCard,
+            {
+              backgroundColor: theme.surface,
+              borderColor: theme.border,
+            },
+          ]}
+        >
+          <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>
+            本月支出
+          </Text>
+          <Text style={[styles.summaryAmount, { color: theme.text }]}>
+            {monthlySpend}
+          </Text>
+        </View>
+      }
+    />
+  );
+}
+
+const styles = StyleSheet.create({
+  summaryCard: {
+    borderRadius: 16,
+    borderWidth: StyleSheet.hairlineWidth,
+    paddingHorizontal: 20,
+    paddingVertical: 18,
+    gap: 6,
+  },
+  summaryLabel: {
+    fontSize: 13,
+    fontWeight: "500",
+  },
+  summaryAmount: {
+    fontSize: 32,
+    fontWeight: "700",
+    fontVariant: ["tabular-nums"],
+    letterSpacing: -0.6,
+  },
+});
diff --git a/apps/mobile/app/_layout.tsx b/apps/mobile/app/_layout.tsx
new file mode 100644
index 0000000..104ba62
--- /dev/null
+++ b/apps/mobile/app/_layout.tsx
@@ -0,0 +1,23 @@
+import { Stack } from "expo-router";
+import { StatusBar } from "expo-status-bar";
+import { SafeAreaProvider } from "react-native-safe-area-context";
+import { useTheme } from "../src/theme";
+
+export default function RootLayout() {
+  const theme = useTheme();
+
+  return (
+    <SafeAreaProvider>
+      <StatusBar style={theme.isDark ? "light" : "dark"} />
+      <Stack
+        screenOptions={{
+          headerShown: false,
+          contentStyle: { backgroundColor: theme.bg },
+        }}
+      >
+        <Stack.Screen name="index" />
+        <Stack.Screen name="(tabs)" />
+      </Stack>
+    </SafeAreaProvider>
+  );
+}
diff --git a/apps/mobile/app/index.tsx b/apps/mobile/app/index.tsx
new file mode 100644
index 0000000..81592f2
--- /dev/null
+++ b/apps/mobile/app/index.tsx
@@ -0,0 +1,6 @@
+import { Redirect } from "expo-router";
+import { ROOT_REDIRECT } from "../src/navigation";
+
+export default function RootIndex() {
+  return <Redirect href={ROOT_REDIRECT} />;
+}
diff --git a/apps/mobile/metro.config.js b/apps/mobile/metro.config.js
new file mode 100644
index 0000000..9554030
--- /dev/null
+++ b/apps/mobile/metro.config.js
@@ -0,0 +1,13 @@
+const path = require("path");
+const { getDefaultConfig } = require("expo/metro-config");
+
+const projectRoot = __dirname;
+const corePackageRoot = path.resolve(projectRoot, "../../packages/core");
+
+/** @type {import('expo/metro-config').MetroConfig} */
+const config = getDefaultConfig(projectRoot);
+
+config.watchFolders = [corePackageRoot];
+config.resolver.nodeModulesPaths = [path.resolve(projectRoot, "node_modules")];
+
+module.exports = config;
diff --git a/apps/mobile/package.json b/apps/mobile/package.json
new file mode 100644
index 0000000..7fee5a4
--- /dev/null
+++ b/apps/mobile/package.json
@@ -0,0 +1,30 @@
+{
+  "name": "jledger-mobile",
+  "version": "0.1.0",
+  "private": true,
+  "main": "expo-router/entry",
+  "scripts": {
+    "start": "expo start --dev-client",
+    "ios": "expo run:ios",
+    "typecheck": "tsc --noEmit",
+    "test": "bun test tests"
+  },
+  "dependencies": {
+    "@expo/vector-icons": "^15.0.2",
+    "@types/react": "~19.3.0",
+    "expo": "~58.1.3",
+    "expo-constants": "~58.0.16",
+    "expo-dev-client": "~58.0.23",
+    "expo-linking": "~58.0.17",
+    "expo-router": "~58.1.0",
+    "expo-status-bar": "~58.0.6",
+    "react": "19.3.0",
+    "react-native": "0.88.2",
+    "react-native-safe-area-context": "~5.11.1",
+    "react-native-screens": "~4.31.0"
+  },
+  "devDependencies": {
+    "@types/bun": "^1.4.5",
+    "typescript": "~6.0.3"
+  }
+}
diff --git a/apps/mobile/src/components/TabScreenShell.tsx b/apps/mobile/src/components/TabScreenShell.tsx
new file mode 100644
index 0000000..31dbe43
--- /dev/null
+++ b/apps/mobile/src/components/TabScreenShell.tsx
@@ -0,0 +1,124 @@
+import type { ReactNode } from "react";
+import { ScrollView, StyleSheet, Text, View } from "react-native";
+import { SafeAreaView } from "react-native-safe-area-context";
+import { Ionicons } from "@expo/vector-icons";
+import type { IoniconName } from "../navigation";
+import { useTheme } from "../theme";
+
+interface TabScreenShellProps {
+  title: string;
+  subtitle: string;
+  icon: IoniconName;
+  emptyTitle: string;
+  emptyHint: string;
+  summary?: ReactNode;
+}
+
+export function TabScreenShell({
+  title,
+  subtitle,
+  icon,
+  emptyTitle,
+  emptyHint,
+  summary,
+}: TabScreenShellProps) {
+  const theme = useTheme();
+
+  return (
+    <SafeAreaView
+      edges={["top", "left", "right"]}
+      style={[styles.safeArea, { backgroundColor: theme.bg }]}
+    >
+      <ScrollView
+        contentContainerStyle={styles.content}
+        showsVerticalScrollIndicator={false}
+      >
+        <View style={styles.header}>
+          <Text style={[styles.title, { color: theme.text }]}>{title}</Text>
+          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
+            {subtitle}
+          </Text>
+        </View>
+
+        {summary}
+
+        <View
+          style={[
+            styles.emptyCard,
+            {
+              backgroundColor: theme.surface,
+              borderColor: theme.border,
+            },
+          ]}
+        >
+          <View
+            style={[
+              styles.iconBadge,
+              { backgroundColor: theme.accentSoft },
+            ]}
+          >
+            <Ionicons name={icon} size={24} color={theme.accent} />
+          </View>
+          <Text style={[styles.emptyTitle, { color: theme.text }]}>
+            {emptyTitle}
+          </Text>
+          <Text style={[styles.emptyHint, { color: theme.textSecondary }]}>
+            {emptyHint}
+          </Text>
+        </View>
+      </ScrollView>
+    </SafeAreaView>
+  );
+}
+
+const styles = StyleSheet.create({
+  safeArea: {
+    flex: 1,
+  },
+  content: {
+    paddingHorizontal: 20,
+    paddingTop: 12,
+    paddingBottom: 32,
+    gap: 16,
+  },
+  header: {
+    gap: 4,
+    paddingVertical: 4,
+  },
+  title: {
+    fontSize: 28,
+    fontWeight: "700",
+    letterSpacing: -0.4,
+  },
+  subtitle: {
+    fontSize: 14,
+    lineHeight: 20,
+  },
+  emptyCard: {
+    borderRadius: 16,
+    borderWidth: StyleSheet.hairlineWidth,
+    paddingHorizontal: 24,
+    paddingVertical: 32,
+    alignItems: "center",
+    gap: 10,
+  },
+  iconBadge: {
+    width: 48,
+    height: 48,
+    borderRadius: 24,
+    alignItems: "center",
+    justifyContent: "center",
+    marginBottom: 4,
+  },
+  emptyTitle: {
+    fontSize: 16,
+    fontWeight: "600",
+    textAlign: "center",
+  },
+  emptyHint: {
+    fontSize: 14,
+    lineHeight: 21,
+    textAlign: "center",
+    maxWidth: 280,
+  },
+});
diff --git a/apps/mobile/src/core.ts b/apps/mobile/src/core.ts
new file mode 100644
index 0000000..8a1f261
--- /dev/null
+++ b/apps/mobile/src/core.ts
@@ -0,0 +1,7 @@
+import { fmtMoney } from "../../../packages/core/src";
+
+export { fmtMoney };
+
+export function getEmptyMonthlySpend(): string {
+  return fmtMoney(0);
+}
diff --git a/apps/mobile/src/navigation.ts b/apps/mobile/src/navigation.ts
new file mode 100644
index 0000000..2dba292
--- /dev/null
+++ b/apps/mobile/src/navigation.ts
@@ -0,0 +1,85 @@
+import type { ComponentProps } from "react";
+import type { Ionicons } from "@expo/vector-icons";
+
+export type TabName = "overview" | "inbox" | "flow" | "budget" | "networth";
+export type IoniconName = ComponentProps<typeof Ionicons>["name"];
+
+export interface TabSpec {
+  readonly name: TabName;
+  readonly title: string;
+  readonly icon: IoniconName;
+  readonly activeIcon: IoniconName;
+}
+
+export const ROOT_REDIRECT = "/(tabs)/overview" as const;
+
+export const EXPECTED_TAB_SPECS: readonly Readonly<{ name: TabName; title: string }>[] = [
+  { name: "overview", title: "总览" },
+  { name: "inbox", title: "收件箱" },
+  { name: "flow", title: "流水" },
+  { name: "budget", title: "预算" },
+  { name: "networth", title: "净值" },
+] as const;
+
+export const TABS: readonly TabSpec[] = [
+  {
+    name: "overview",
+    title: "总览",
+    icon: "pie-chart-outline",
+    activeIcon: "pie-chart",
+  },
+  {
+    name: "inbox",
+    title: "收件箱",
+    icon: "file-tray-outline",
+    activeIcon: "file-tray",
+  },
+  {
+    name: "flow",
+    title: "流水",
+    icon: "list-outline",
+    activeIcon: "list",
+  },
+  {
+    name: "budget",
+    title: "预算",
+    icon: "wallet-outline",
+    activeIcon: "wallet",
+  },
+  {
+    name: "networth",
+    title: "净值",
+    icon: "bar-chart-outline",
+    activeIcon: "bar-chart",
+  },
+] as const;
+
+export interface TabsValidationResult {
+  ok: boolean;
+  errors: string[];
+}
+
+export function validateTabsConfig(
+  tabs: readonly { name: string; title: string }[],
+): TabsValidationResult {
+  const errors: string[] = [];
+
+  if (tabs.length !== EXPECTED_TAB_SPECS.length) {
+    errors.push(`Expected ${EXPECTED_TAB_SPECS.length} tabs, received ${tabs.length}`);
+  }
+
+  for (let i = 0; i < EXPECTED_TAB_SPECS.length; i += 1) {
+    const expected = EXPECTED_TAB_SPECS[i];
+    const actual = tabs[i];
+    if (!expected || !actual) continue;
+
+    if (actual.name !== expected.name) {
+      errors.push(`Tab #${i + 1} name must be "${expected.name}", got "${actual.name}"`);
+    }
+    if (actual.title !== expected.title) {
+      errors.push(`Tab "${expected.name}" title must be "${expected.title}", got "${actual.title}"`);
+    }
+  }
+
+  return { ok: errors.length === 0, errors };
+}
diff --git a/apps/mobile/src/theme.ts b/apps/mobile/src/theme.ts
new file mode 100644
index 0000000..331adef
--- /dev/null
+++ b/apps/mobile/src/theme.ts
@@ -0,0 +1,51 @@
+import { useColorScheme } from "react-native";
+
+export interface ThemePalette {
+  readonly isDark: boolean;
+  readonly bg: string;
+  readonly surface: string;
+  readonly surfaceSubtle: string;
+  readonly text: string;
+  readonly textSecondary: string;
+  readonly textMuted: string;
+  readonly border: string;
+  readonly accent: string;
+  readonly accentSoft: string;
+  readonly tabBarBg: string;
+  readonly tabBarInactive: string;
+}
+
+export const LIGHT_THEME: ThemePalette = {
+  isDark: false,
+  bg: "#F6F7F9",
+  surface: "#FFFFFF",
+  surfaceSubtle: "#EEF1F5",
+  text: "#111827",
+  textSecondary: "#5F6B7A",
+  textMuted: "#8B95A5",
+  border: "#E5E9F0",
+  accent: "#0F766E",
+  accentSoft: "#E6F4F1",
+  tabBarBg: "#FFFFFF",
+  tabBarInactive: "#7A8699",
+};
+
+export const DARK_THEME: ThemePalette = {
+  isDark: true,
+  bg: "#0B0E11",
+  surface: "#151A21",
+  surfaceSubtle: "#1E252F",
+  text: "#F3F5F8",
+  textSecondary: "#9AA5B4",
+  textMuted: "#6E7A8A",
+  border: "#242C37",
+  accent: "#2DD4BF",
+  accentSoft: "#132E2B",
+  tabBarBg: "#11161C",
+  tabBarInactive: "#7C8798",
+};
+
+export function useTheme(): ThemePalette {
+  const scheme = useColorScheme();
+  return scheme === "dark" ? DARK_THEME : LIGHT_THEME;
+}
diff --git a/apps/mobile/tests/core-integration.test.ts b/apps/mobile/tests/core-integration.test.ts
new file mode 100644
index 0000000..d49a225
--- /dev/null
+++ b/apps/mobile/tests/core-integration.test.ts
@@ -0,0 +1,39 @@
+import { describe, expect, it } from "bun:test";
+import { readFileSync } from "node:fs";
+import path from "node:path";
+import { fmtMoney, getEmptyMonthlySpend } from "../src/core";
+
+const MOBILE_ROOT = path.resolve(import.meta.dir, "..");
+
+describe("packages/core integration", () => {
+  it("formats empty overview spend as CAD zero via fmtMoney(0)", () => {
+    expect(getEmptyMonthlySpend()).toBe("$0.00");
+    expect(fmtMoney(0)).toBe("$0.00");
+    expect(fmtMoney(-0)).toBe("$0.00");
+  });
+
+  it("formats synthetic positive, negative, and large cent values accurately", () => {
+    expect(fmtMoney(5)).toBe("$0.05");
+    expect(fmtMoney(100)).toBe("$1.00");
+    expect(fmtMoney(12345)).toBe("$123.45");
+    expect(fmtMoney(1234567)).toBe("$12,345.67");
+    expect(fmtMoney(-500)).toBe("−$5.00");
+    // Ensure unicode minus sign rather than ASCII hyphen
+    expect(fmtMoney(-500)).not.toBe("-$5.00");
+  });
+
+  it("imports from the shared packages/core relative contract and wires it into overview", () => {
+    const coreBridge = readFileSync(
+      path.join(MOBILE_ROOT, "src", "core.ts"),
+      "utf8",
+    );
+    expect(coreBridge).toContain('from "../../../packages/core/src"');
+
+    const overviewSource = readFileSync(
+      path.join(MOBILE_ROOT, "app", "(tabs)", "overview.tsx"),
+      "utf8",
+    );
+    expect(overviewSource).toContain("getEmptyMonthlySpend");
+    expect(overviewSource).not.toMatch(/\$\d/);
+  });
+});
diff --git a/apps/mobile/tests/navigation.test.ts b/apps/mobile/tests/navigation.test.ts
new file mode 100644
index 0000000..e5e77ee
--- /dev/null
+++ b/apps/mobile/tests/navigation.test.ts
@@ -0,0 +1,142 @@
+import { describe, expect, it } from "bun:test";
+import { readdirSync, readFileSync, statSync } from "node:fs";
+import path from "node:path";
+import {
+  EXPECTED_TAB_SPECS,
+  ROOT_REDIRECT,
+  TABS,
+  validateTabsConfig,
+} from "../src/navigation";
+
+const MOBILE_ROOT = path.resolve(import.meta.dir, "..");
+const APP_DIR = path.join(MOBILE_ROOT, "app");
+const TABS_DIR = path.join(APP_DIR, "(tabs)");
+
+function walkFiles(dir: string): string[] {
+  const results: string[] = [];
+  for (const entry of readdirSync(dir)) {
+    const full = path.join(dir, entry);
+    if (statSync(full).isDirectory()) {
+      results.push(...walkFiles(full));
+    } else {
+      results.push(full);
+    }
+  }
+  return results;
+}
+
+describe("mobile navigation schema", () => {
+  it("defines the exact five Chinese tabs in required order", () => {
+    const result = validateTabsConfig(TABS);
+    expect(result.ok).toBe(true);
+    expect(result.errors).toEqual([]);
+    expect(TABS.map((t) => t.name)).toEqual([
+      "overview",
+      "inbox",
+      "flow",
+      "budget",
+      "networth",
+    ]);
+    expect(TABS.map((t) => t.title)).toEqual([
+      "总览",
+      "收件箱",
+      "流水",
+      "预算",
+      "净值",
+    ]);
+  });
+
+  it("rejects swapped, missing, extra, or mislabeled tabs", () => {
+    const swapped = [TABS[1]!, TABS[0]!, TABS[2]!, TABS[3]!, TABS[4]!];
+    expect(validateTabsConfig(swapped).ok).toBe(false);
+
+    const missing = TABS.slice(0, 4);
+    expect(validateTabsConfig(missing).ok).toBe(false);
+
+    const extra = [...TABS, { name: "settings", title: "设置" }];
+    expect(validateTabsConfig(extra).ok).toBe(false);
+
+    const wrongLabel = TABS.map((t) =>
+      t.name === "flow" ? { ...t, title: "明细" } : t,
+    );
+    const labelResult = validateTabsConfig(wrongLabel);
+    expect(labelResult.ok).toBe(false);
+    expect(labelResult.errors.some((e) => e.includes("流水"))).toBe(true);
+  });
+
+  it("redirects root to overview without adding an extra tab", () => {
+    expect(ROOT_REDIRECT).toBe("/(tabs)/overview");
+    const rootIndexSource = readFileSync(path.join(APP_DIR, "index.tsx"), "utf8");
+    expect(rootIndexSource).toContain("Redirect");
+    expect(rootIndexSource).toContain("ROOT_REDIRECT");
+
+    const tabRouteFiles = readdirSync(TABS_DIR).sort();
+    const expectedFiles = [
+      "_layout.tsx",
+      ...EXPECTED_TAB_SPECS.map((t) => `${t.name}.tsx`),
+    ].sort();
+    expect(tabRouteFiles).toEqual(expectedFiles);
+  });
+
+  it("keeps test files out of the expo-router tree", () => {
+    const routerFiles = walkFiles(APP_DIR);
+    const testLike = routerFiles.filter((f) =>
+      /\.(test|spec)\.(ts|tsx|js|jsx)$/i.test(f),
+    );
+    expect(testLike).toEqual([]);
+  });
+});
+
+describe("mobile project and metro configuration", () => {
+  it("configures expo-dev-client and expo-router in package.json and app.json", () => {
+    const pkg = JSON.parse(
+      readFileSync(path.join(MOBILE_ROOT, "package.json"), "utf8"),
+    ) as {
+      main?: string;
+      dependencies?: Record<string, string>;
+    };
+    expect(pkg.main).toBe("expo-router/entry");
+    expect(pkg.dependencies?.["expo-dev-client"]).toBeDefined();
+    expect(pkg.dependencies?.["expo-router"]).toBeDefined();
+
+    const appJson = JSON.parse(
+      readFileSync(path.join(MOBILE_ROOT, "app.json"), "utf8"),
+    ) as {
+      expo: {
+        scheme?: string;
+        userInterfaceStyle?: string;
+        plugins?: unknown[];
+        ios?: { bundleIdentifier?: string };
+      };
+    };
+    expect(appJson.expo.scheme).toBe("jledger");
+    expect(appJson.expo.userInterfaceStyle).toBe("automatic");
+    expect(appJson.expo.ios?.bundleIdentifier).toBe("com.jledger.app");
+    expect(appJson.expo.plugins).toContain("expo-router");
+  });
+
+  it("watches ../../packages/core and isolates apps/mobile/node_modules in Metro", () => {
+    const metroConfig = require("../metro.config.js") as {
+      watchFolders?: string[];
+      resolver?: { nodeModulesPaths?: string[] };
+    };
+    const expectedCore = path.resolve(MOBILE_ROOT, "../../packages/core");
+    const expectedNodeModules = path.resolve(MOBILE_ROOT, "node_modules");
+
+    expect(metroConfig.watchFolders).toContain(expectedCore);
+    expect(metroConfig.resolver?.nodeModulesPaths).toContain(expectedNodeModules);
+  });
+
+  it("contains no networking calls in P0 app or src code", () => {
+    const sourceFiles = [
+      ...walkFiles(APP_DIR),
+      ...walkFiles(path.join(MOBILE_ROOT, "src")),
+    ];
+    for (const file of sourceFiles) {
+      const text = readFileSync(file, "utf8");
+      expect(text).not.toMatch(/\bfetch\s*\(/);
+      expect(text).not.toMatch(/\bXMLHttpRequest\b/);
+      expect(text).not.toMatch(/https?:\/\//);
+    }
+  });
+});
diff --git a/apps/mobile/tsconfig.json b/apps/mobile/tsconfig.json
new file mode 100644
index 0000000..4541bbe
--- /dev/null
+++ b/apps/mobile/tsconfig.json
@@ -0,0 +1,10 @@
+{
+  "extends": "expo/tsconfig.base",
+  "compilerOptions": {
+    "strict": true,
+    "noUncheckedIndexedAccess": true,
+    "types": ["bun"]
+  },
+  "include": ["**/*.ts", "**/*.tsx", ".expo/types/**/*.ts", "expo-env.d.ts"],
+  "exclude": ["node_modules"]
+}
(Read the files above for context if needed; do not search the whole repository.)

## Checkpoints
1. Does Expo Router reach all five tabs and only these, with no runtime blockers? 2. Is shared-core integration plausible without root workspaces? 3. Any actual regression in test coverage or data boundaries?

## Reply (English, ≤ 180 words), EXACTLY this format (pasted into .agents/REVIEWS.md)

## p0-app - review 1 - codex:astra (gpt-6.3-astra/medium) - <date>
VERDICT: PASS | FAIL | BLOCKED
| # | Severity (critical/major/minor) | File:line | Defect | Fix |
|---|---|---|---|---|
Categories: <comma list from boundary, test, compat, infra, spec>

PASS = no critical/major defect (minor-only may PASS with notes). Real defects only, no style nits. BLOCKED = missing evidence or an external dependency; say what is missing.
