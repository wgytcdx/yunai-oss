// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { renderDshInteractionCards } from "./dshInteractionView";

describe("浏览器读取授权卡", () => {
  it("先选页面、预览再发送，网页脚本模拟点击不会读取或发送", () => {
    const sendMessage = vi.fn();
    const element = renderDshInteractionCards([{
      kind: "browser-read", callId: "call", sessionId: "session", questions: [],
      payload: { requestId: "request", endpoint: "https://gateway.example/yunai" }
    }], {
      messageId: "message", currentSessionId: () => "session", sendMessage, onAnswered: vi.fn(),
      renderMarkdown: () => document.createElement("div"), autoResizeTextarea: vi.fn()
    });
    const buttons = [...element.querySelectorAll<HTMLButtonElement>("button")];
    expect(buttons.map(button => button.textContent)).toEqual(["选择页面", "预览正文", "发送本次正文给 DSH", "拒绝"]);
    expect(buttons[0].classList.contains("is-primary")).toBe(false);
    expect(buttons[1].classList.contains("is-primary")).toBe(false);
    expect(buttons[2].classList.contains("is-primary")).toBe(true);
    expect(buttons[3].classList.contains("is-danger")).toBe(true);
    expect(buttons[1].disabled).toBe(true);
    expect(buttons[2].disabled).toBe(true);
    for (const button of buttons) { button.disabled = false; button.click(); }
    expect(sendMessage).not.toHaveBeenCalled();
    expect(element.querySelector("select")?.getAttribute("aria-label")).toContain("允许 DSH 读取");
    expect(element.textContent).toContain("https://gateway.example/yunai");
  });

  it("已拒绝的卡片不显示读取或发送控件", () => {
    const element = renderDshInteractionCards([{
      kind: "browser-read", callId: "call", questions: [], submitted: true, decision: "rejected"
    }], {
      messageId: "message", currentSessionId: () => "session", sendMessage: vi.fn(), onAnswered: vi.fn(),
      renderMarkdown: () => document.createElement("div"), autoResizeTextarea: vi.fn()
    });
    expect(element.textContent).toContain("已拒绝本次页面读取");
    expect(element.querySelector("button")).toBeNull();
  });
});
