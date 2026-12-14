import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import {
  EXPECTED_TAB_SPECS,
  ROOT_REDIRECT,
  TABS,
  validateTabsConfig,
} from "../src/navigation";

const MOBILE_ROOT = path.resolve(import.meta.dir, "..");
const APP_DIR = path.join(MOBILE_ROOT, "app");
const TABS_DIR = path.join(APP_DIR, "(tabs)");

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      results.push(...walkFiles(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

describe("mobile navigation schema", () => {
  it("defines the exact five Chinese tabs in required order", () => {
    const result = validateTabsConfig(TABS);
    expect(result.ok).toBe(true);
    expect(result.errors).toEqual([]);
    expect(TABS.map((t) => t.name)).toEqual([
      "overview",
      "inbox",
      "flow",
      "budget",
      "networth",
    ]);
    expect(TABS.map((t) => t.title)).toEqual([
      "总览",
      "收件箱",
      "流水",
      "预算",
      "净值",
    ]);
  });

  it("rejects swapped, missing, extra, or mislabeled tabs", () => {
    const swapped = [TABS[1]!, TABS[0]!, TABS[2]!, TABS[3]!, TABS[4]!];
    expect(validateTabsConfig(swapped).ok).toBe(false);

    const missing = TABS.slice(0, 4);
    expect(validateTabsConfig(missing).ok).toBe(false);

    const extra = [...TABS, { name: "settings", title: "设置" }];
    expect(validateTabsConfig(extra).ok).toBe(false);

    const wrongLabel = TABS.map((t) =>
      t.name === "flow" ? { ...t, title: "明细" } : t,
    );
    const labelResult = validateTabsConfig(wrongLabel);
    expect(labelResult.ok).toBe(false);
    expect(labelResult.errors.some((e) => e.includes("流水"))).toBe(true);
  });

  it("redirects root to overview without adding an extra tab", () => {
    expect(ROOT_REDIRECT).toBe("/(tabs)/overview");
    const rootIndexSource = readFileSync(path.join(APP_DIR, "index.tsx"), "utf8");
    expect(rootIndexSource).toContain("Redirect");
    expect(rootIndexSource).toContain("ROOT_REDIRECT");

    const tabRouteFiles = readdirSync(TABS_DIR).sort();
    const expectedFiles = [
      "_layout.tsx",
      ...EXPECTED_TAB_SPECS.map((t) => `${t.name}.tsx`),
    ].sort();
    expect(tabRouteFiles).toEqual(expectedFiles);
  });

  it("keeps test files out of the expo-router tree", () => {
    const routerFiles = walkFiles(APP_DIR);
    const testLike = routerFiles.filter((f) =>
      /\.(test|spec)\.(ts|tsx|js|jsx)$/i.test(f),
    );
    expect(testLike).toEqual([]);
  });
});

describe("mobile project and metro configuration", () => {
  it("configures expo-dev-client and expo-router in package.json and app.json", () => {
    const pkg = JSON.parse(
      readFileSync(path.join(MOBILE_ROOT, "package.json"), "utf8"),
    ) as {
      main?: string;
      dependencies?: Record<string, string>;
    };
    expect(pkg.main).toBe("expo-router/entry");
    expect(pkg.dependencies?.["expo-dev-client"]).toBeDefined();
    expect(pkg.dependencies?.["expo-router"]).toBeDefined();

    const appJson = JSON.parse(
      readFileSync(path.join(MOBILE_ROOT, "app.json"), "utf8"),
    ) as {
      expo: {
        scheme?: string;
        userInterfaceStyle?: string;
        plugins?: unknown[];
        ios?: { bundleIdentifier?: string };
      };
    };
    expect(appJson.expo.scheme).toBe("jledger");
    expect(appJson.expo.userInterfaceStyle).toBe("automatic");
    expect(appJson.expo.ios?.bundleIdentifier).toBe("com.jledger.app");
    expect(appJson.expo.plugins).toContain("expo-router");
  });

  it("watches ../../packages/core and isolates apps/mobile/node_modules in Metro", () => {
    const metroConfig = require("../metro.config.js") as {
      watchFolders?: string[];
      resolver?: { nodeModulesPaths?: string[] };
    };
    const expectedCore = path.resolve(MOBILE_ROOT, "../../packages/core");
    const expectedNodeModules = path.resolve(MOBILE_ROOT, "node_modules");

    expect(metroConfig.watchFolders).toContain(expectedCore);
    expect(metroConfig.resolver?.nodeModulesPaths).toEqual([expectedNodeModules]);
  });

  it("contains no networking calls in P0 app or src code", () => {
    const sourceFiles = [
      ...walkFiles(APP_DIR),
      ...walkFiles(path.join(MOBILE_ROOT, "src")),
    ];
    for (const file of sourceFiles) {
      const text = readFileSync(file, "utf8");
      expect(text).not.toMatch(/\bfetch\s*\(/);
      expect(text).not.toMatch(/\bXMLHttpRequest\b/);
      expect(text).not.toMatch(/https?:\/\//);
    }
  });
});
