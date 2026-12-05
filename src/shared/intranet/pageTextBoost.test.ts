import { describe, expect, it } from "vitest";
import { boilerplateStats, boostPageText, dedupeConsecutive, isBoilerplateLine } from "./pageTextBoost";

describe("内网正文采集增强", () => {
  it("识别页码、打印时间与内部资料样板行", () => {
    expect(isBoilerplateLine("第 3 页 共 10 页")).toBe(true);
    expect(isBoilerplateLine("打印时间：2026-11-03 10:00")).toBe(true);
    expect(isBoilerplateLine("内部资料 请勿外传")).toBe(true);
    expect(isBoilerplateLine("这是正文内容")).toBe(false);
  });

  it("去除样板行并合并连续重复行", () => {
    const text = ["采购申请说明", "采购申请说明", "打印时间：2026-11-03", "第 1 页 共 2 页", "结论：同意"].join("\n");
    const out = boostPageText(text);
    expect(out).toContain("采购申请说明");
    expect(out).not.toContain("打印时间");
    expect(out).not.toContain("第 1 页");
    // 连续重复行合并为一处
    expect(out.split("采购申请说明").length - 1).toBe(1);
  });

  it("可分别关闭去样板与去重", () => {
    const out = boostPageText("A\nA\n打印时间：x", { dropBoilerplate: false, dedupe: false });
    expect(out).toBe("A\nA\n打印时间：x");
  });

  it("统计样板行数量", () => {
    expect(boilerplateStats("正文\n第 1 页 共 2 页\n结论").removed).toBe(1);
  });

  it("连续去重保留非相邻重复", () => {
    expect(dedupeConsecutive(["A", "A", "B", "A"])).toEqual(["A", "B", "A"]);
  });
});
