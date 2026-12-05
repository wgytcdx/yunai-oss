import { describe, expect, it } from "vitest";
import {
  isEmptyTemplate,
  listPromptTemplateVariables,
  renderPromptTemplate
} from "./promptTemplate";

describe("内网提示词模板变量", () => {
  it("把支持的变量替换为上下文值", () => {
    const text = renderPromptTemplate(
      "请总结《{{title}}》，来源 {{domain}}，日期 {{date}}。",
      { title: "采购申请单", domain: "oa.intranet.local", date: Date.UTC(2026, 10, 3) }
    );
    expect(text).toContain("采购申请单");
    expect(text).toContain("oa.intranet.local");
    expect(text).toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(text).not.toContain("{{");
  });

  it("保留不支持的变量占位符，避免误删用户内容", () => {
    const text = renderPromptTemplate("{{title}} 与 {{unknown}}", { title: "A" });
    expect(text).toBe("A 与 {{unknown}}");
  });

  it("允许变量名带空格并去重列出", () => {
    expect(listPromptTemplateVariables("{{ title }} 和 {{domain}} 和 {{ title }}")).toEqual(["title", "domain"]);
  });

  it("空模板与空值返回空字符串", () => {
    expect(isEmptyTemplate("   ")).toBe(true);
    expect(renderPromptTemplate("", { title: "x" })).toBe("");
    expect(renderPromptTemplate("{{domain}}", {})).toBe("");
  });
});
