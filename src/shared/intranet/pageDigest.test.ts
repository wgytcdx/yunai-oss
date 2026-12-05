import { describe, expect, it } from "vitest";
import { buildPageDigest, renderPageDigest } from "./pageDigest";

const doc = [
  "采购管理办法",
  "第一章 总则",
  "本办法适用于公司内部采购活动。",
  "采购应遵循公开、公平、公正原则。",
  "第二章 审批",
  "金额超过五万元需分管领导审批。",
  "金额超过二十万元需总经理审批。"
].join("\n");

describe("内网页面摘要骨架", () => {
  it("抽取标题与章节要点", () => {
    const digest = buildPageDigest(doc);
    expect(digest.title).toBe("采购管理办法");
    expect(digest.sections.length).toBeGreaterThanOrEqual(2);
    const rendered = renderPageDigest(digest);
    expect(rendered).toContain("总则");
    expect(rendered).toContain("审批");
  });

  it("超长正文按预算裁剪并标记", () => {
    const long = ["规范标题", ...Array.from({ length: 80 }, (_, i) => `第${i + 1}条 这是一段比较长的规范条款内容，用于测试按预算裁剪是否生效。`)].join("\n");
    const digest = buildPageDigest(long, 300);
    expect(digest.truncated).toBe(true);
    expect(renderPageDigest(digest).length).toBeLessThanOrEqual(300 + 60);
  });

  it("空文本返回空骨架", () => {
    const digest = buildPageDigest("");
    expect(digest.sections).toHaveLength(0);
  });
});
