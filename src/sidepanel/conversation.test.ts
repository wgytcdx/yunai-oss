import { describe, expect, it } from "vitest";
import { emptyConversation, sidePanelRequest } from "./conversation";

describe("side panel conversation context", () => {
  it("sends only the question until material is deliberately added", () => {
    expect(sidePanelRequest(emptyConversation(), "你好", "", "custom")).toEqual({ action: "custom", selectedText: "你好" });
    expect(sidePanelRequest(emptyConversation(), "请指出期限", "制度正文", "summarize")).toEqual({ action: "summarize", selectedText: "制度正文", userQuestion: "请指出期限" });
  });
  it("bounds local follow-up history and sends a plain message in a DSH session", () => {
    const record = emptyConversation(); record.baseConversationText = "原文".repeat(8000);
    record.messages = [{ id: "m", createdAt: 1, role: "assistant", content: "旧内容".repeat(8000) + "最新结论", action: "summarize", triggerSource: "toolbar", status: "done", sourceText: "" }];
    const request = sidePanelRequest(record, "继续", "", "translate");
    expect(request.selectedText.length).toBeLessThanOrEqual(12000);
    expect(request.selectedText).toContain("最新结论"); expect(request.userQuestion).toBe("继续");
    record.dshSessionId = "session-1";
    expect(sidePanelRequest(record, "换个话题", "旧材料", "summarize")).toEqual({ action: "custom", selectedText: "换个话题", dshSessionId: "session-1" }); expect(request.action).toBe("custom");
  });
  it("sends the selected pages within the text budget on every turn", () => {
    const record = emptyConversation();
    const files = [{ id: "page", name: "长页面", sourceUrl: "https://example.com", content: "文".repeat(16000) }];
    expect(sidePanelRequest(record, "分析", "", "custom", files).selectedText).toHaveLength(12000);
    record.messages = [{ id: "a", role: "assistant", content: "历史回答", createdAt: 1, sourceText: "", action: "custom", triggerSource: "toolbar", status: "done" }];
    const request = sidePanelRequest(record, "继续", "", "custom", files);
    expect(request.selectedText.length).toBeLessThanOrEqual(12000); expect(request.userQuestion).toBe("继续");
    expect(request.selectedText).toContain("历史回答");
    expect(request.selectedText.split("对话历史：")[0].trim()).toHaveLength(8000);
  });

});
