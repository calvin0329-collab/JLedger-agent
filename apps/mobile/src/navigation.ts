import type { ComponentProps } from "react";
import type Ionicons from "@expo/vector-icons/Ionicons";

export type TabName = "overview" | "inbox" | "flow" | "budget" | "networth";
export type IoniconName = ComponentProps<typeof Ionicons>["name"];

export interface TabSpec {
  readonly name: TabName;
  readonly title: string;
  readonly icon: IoniconName;
  readonly activeIcon: IoniconName;
}

export const ROOT_REDIRECT = "/(tabs)/overview" as const;

export const EXPECTED_TAB_SPECS: readonly Readonly<{ name: TabName; title: string }>[] = [
  { name: "overview", title: "总览" },
  { name: "inbox", title: "收件箱" },
  { name: "flow", title: "流水" },
  { name: "budget", title: "预算" },
  { name: "networth", title: "净值" },
] as const;

export const TABS: readonly TabSpec[] = [
  {
    name: "overview",
    title: "总览",
    icon: "pie-chart-outline",
    activeIcon: "pie-chart",
  },
  {
    name: "inbox",
    title: "收件箱",
    icon: "file-tray-outline",
    activeIcon: "file-tray",
  },
  {
    name: "flow",
    title: "流水",
    icon: "list-outline",
    activeIcon: "list",
  },
  {
    name: "budget",
    title: "预算",
    icon: "wallet-outline",
    activeIcon: "wallet",
  },
  {
    name: "networth",
    title: "净值",
    icon: "bar-chart-outline",
    activeIcon: "bar-chart",
  },
] as const;

export interface TabsValidationResult {
  ok: boolean;
  errors: string[];
}

export function validateTabsConfig(
  tabs: readonly { name: string; title: string }[],
): TabsValidationResult {
  const errors: string[] = [];

  if (tabs.length !== EXPECTED_TAB_SPECS.length) {
    errors.push(`Expected ${EXPECTED_TAB_SPECS.length} tabs, received ${tabs.length}`);
  }

  for (let i = 0; i < EXPECTED_TAB_SPECS.length; i += 1) {
    const expected = EXPECTED_TAB_SPECS[i];
    const actual = tabs[i];
    if (!expected || !actual) continue;

    if (actual.name !== expected.name) {
      errors.push(`Tab #${i + 1} name must be "${expected.name}", got "${actual.name}"`);
    }
    if (actual.title !== expected.title) {
      errors.push(`Tab "${expected.name}" title must be "${expected.title}", got "${actual.title}"`);
    }
  }

  return { ok: errors.length === 0, errors };
}
