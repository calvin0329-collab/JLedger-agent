import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fmtMoney, getEmptyMonthlySpend } from "../src/core";

const MOBILE_ROOT = path.resolve(import.meta.dir, "..");

describe("packages/core integration", () => {
  it("formats empty overview spend as CAD zero via fmtMoney(0)", () => {
    expect(getEmptyMonthlySpend()).toBe("$0.00");
    expect(fmtMoney(0)).toBe("$0.00");
    expect(fmtMoney(-0)).toBe("$0.00");
  });

  it("formats synthetic positive, negative, and large cent values accurately", () => {
    expect(fmtMoney(5)).toBe("$0.05");
    expect(fmtMoney(100)).toBe("$1.00");
    expect(fmtMoney(12345)).toBe("$123.45");
    expect(fmtMoney(1234567)).toBe("$12,345.67");
    expect(fmtMoney(-500)).toBe("−$5.00");
    // Ensure unicode minus sign rather than ASCII hyphen
    expect(fmtMoney(-500)).not.toBe("-$5.00");
  });

  it("imports from the shared packages/core relative contract and wires it into overview", () => {
    const coreBridge = readFileSync(
      path.join(MOBILE_ROOT, "src", "core.ts"),
      "utf8",
    );
    expect(coreBridge).toContain('from "../../../packages/core/src"');

    const overviewSource = readFileSync(
      path.join(MOBILE_ROOT, "app", "(tabs)", "overview.tsx"),
      "utf8",
    );
    expect(overviewSource).toContain("getEmptyMonthlySpend");
    expect(overviewSource).not.toMatch(/\$\d/);
  });
});
