import { describe, expect, it } from "vitest";
import { exportConversationMarkdown, formatTimestamp } from "./conversationExport";

const messages = [
  { role: "user" as const, content: "请总结这条审批", action: "summarize" as const, createdAt: Date.UTC(2026, 10, 3, 2, 5) },
  { role: "assistant" as const, content: "结论：同意。", action: "summarize" as const, createdAt: Date.UTC(2026, 10, 3, 2, 6) },
  { role: "user" as const, content: "再补充风险", action: "custom" as const }
];

describe("内网对话导出", () => {
  it("导出全部轮次并带动作标签", () => {
    const md = exportConversationMarkdown(messages, { title: "采购审批复盘" });
    expect(md).toContain("# 采购审批复盘");
    expect(md).toContain("总结");
    expect(md).toContain("结论：同意。");
  });

  it("可只导出选中轮次", () => {
    const md = exportConversationMarkdown(messages, { messageIndexes: [1] });
    expect(md).toContain("结论：同意。");
    expect(md).not.toContain("再补充风险");
  });

  it("可选附时间戳与来源", () => {
    const md = exportConversationMarkdown(messages, { withTimestamps: true, withSources: true, sourceUrl: "http://oa.intranet/flow/1" });
    expect(md).toContain("页面来源：http://oa.intranet/flow/1");
    expect(md).toMatch(/2026-11-03/);
  });

  it("空消息返回空串", () => {
    expect(exportConversationMarkdown([])).toBe("");
  });

  it("时间格式固定到分钟", () => {
    expect(formatTimestamp(Date.UTC(2026, 0, 2, 3, 4))).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
  });
});
