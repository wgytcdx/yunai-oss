import { describe, expect, it } from "vitest";
import { estimateTokens, evaluateBudget, truncateKeepEnds } from "./tokenBudget";

describe("内网文档预算估算", () => {
  it("中文按近似 1 字 1 token 估算", () => {
    expect(estimateTokens("内部审批流程说明")).toBe(8);
  });

  it("预算内不触发裁剪", () => {
    const result = evaluateBudget("简短的需求说明", 100);
    expect(result.overBudget).toBe(false);
    expect(result.keepHead).toBe(7);
  });

  it("超预算时给出首尾保留建议", () => {
    const text = "流".repeat(2000);
    const result = evaluateBudget(text, 500);
    expect(result.overBudget).toBe(true);
    expect(result.keepHead).toBeGreaterThan(0);
    expect(result.keepTail).toBeGreaterThan(0);
    expect(result.keepHead + result.keepTail).toBeLessThan(text.length);
  });

  it("按首尾裁剪并保留省略标记", () => {
    const text = "A".repeat(100) + "B".repeat(100);
    const out = truncateKeepEnds(text, 10, 10);
    expect(out.startsWith("A".repeat(10))).toBe(true);
    expect(out.endsWith("B".repeat(10))).toBe(true);
    expect(out).toContain("省略中段");
  });
});
