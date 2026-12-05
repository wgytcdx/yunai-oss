import { describe, expect, it, vi } from "vitest";
import { resolveConversationStart } from "./conversationStart";

describe("conversation start context", () => {
  it("starts a fresh conversation without reading the current page by default", async () => {
    const readPageText = vi.fn(async () => "当前页面正文");

    const result = await resolveConversationStart({
      question: "你好，请介绍一下自己",
      readPageText
    });

    expect(readPageText).not.toHaveBeenCalled();
    expect(result).toEqual({
      sourceText: "你好，请介绍一下自己",
      contextText: "",
      usedPageContext: false
    });
  });

  it("reads the current page only when page context is explicitly requested", async () => {
    const readPageText = vi.fn(async () => "当前页面正文");

    const result = await resolveConversationStart({
      question: "请总结",
      includePageContext: true,
      readPageText
    });

    expect(readPageText).toHaveBeenCalledOnce();
    expect(result).toEqual({
      sourceText: "当前页面正文",
      contextText: "当前页面正文",
      usedPageContext: true
    });
  });

  it("uses explicitly added material without reading the current page", async () => {
    const readPageText = vi.fn(async () => "当前页面正文");

    const result = await resolveConversationStart({
      question: "请基于资料回答",
      explicitContext: "已添加资料",
      includePageContext: true,
      readPageText
    });

    expect(readPageText).not.toHaveBeenCalled();
    expect(result.contextText).toBe("已添加资料");
    expect(result.usedPageContext).toBe(false);
  });
});
