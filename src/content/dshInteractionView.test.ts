// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { renderDshInteractionCards } from "./dshInteractionView";
import type { DshQuestionState, RuntimeMessage } from "../shared/types";

function deps(overrides: Partial<Parameters<typeof renderDshInteractionCards>[1]> = {}) {
  return {
    messageId: "message-1",
    currentSessionId: () => "session-fallback",
    renderMarkdown: (source: string) => {
      const element = document.createElement("div");
      element.textContent = source;
      return element;
    },
    autoResizeTextarea: vi.fn(),
    sendMessage: vi.fn(async (_message: RuntimeMessage) => ({ ok: true })),
    onAnswered: vi.fn(),
    ...overrides
  };
}

describe("DSH 交互卡片渲染", () => {
  it("无选项时渲染输入框并提交 custom 答案", async () => {
    const batch: DshQuestionState = {
      sessionId: "session-1",
      callId: "call-1",
      questions: [{ id: "nickname", question: "请输入你的昵称。" }]
    };
    const view = deps();
    const element = renderDshInteractionCards([batch], view);
    const input = element.querySelector<HTMLInputElement>(".yunai-question-custom");
    expect(input).toBeTruthy();
    expect(input?.placeholder).toBe("输入回答");
    input!.value = "小芋";
    element.querySelector<HTMLButtonElement>(".yunai-question-submit")!.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(view.sendMessage).toHaveBeenCalledWith({
      type: "yunai:dshAnswer",
      payload: {
        sessionId: "session-1",
        callId: "call-1",
        answers: [{ id: "nickname", selected: [], custom: "小芋" }]
      }
    });
    expect(view.onAnswered).toHaveBeenCalledWith("call-1", {
      answers: [{ id: "nickname", selected: [], custom: "小芋" }]
    });
  });

  it("渲染 detail 与 plan-review，并提交选项答案", async () => {
    const batch: DshQuestionState = {
      callId: "plan-1",
      questions: [{
        id: "plan-review",
        header: "Plan review",
        question: "Approve this plan?",
        detail: "# 计划\n\n- 第一步",
        intent: { kind: "plan-review", approve: "Approve" },
        options: [{ label: "Approve" }, { label: "Keep planning" }]
      }]
    };
    const view = deps();
    const element = renderDshInteractionCards([batch], view);
    expect(element.querySelector(".yunai-question-plan")).toBeTruthy();
    expect(element.textContent).toContain("查看计划全文");
    const buttons = element.querySelectorAll<HTMLButtonElement>(".yunai-question-option");
    expect(buttons).toHaveLength(2);
    buttons[0].click();
    element.querySelector<HTMLButtonElement>(".yunai-question-submit")!.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(view.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
      payload: expect.objectContaining({
        answers: [{ id: "plan-review", selected: ["Approve"] }]
      })
    }));
  });

  it("多选问题保留多个选中标签", async () => {
    const batch: DshQuestionState = {
      callId: "multi-1",
      questions: [{
        id: "features",
        question: "选择功能",
        multiSelect: true,
        options: [{ label: "A" }, { label: "B" }, { label: "C" }]
      }]
    };
    const view = deps();
    const element = renderDshInteractionCards([batch], view);
    const buttons = element.querySelectorAll<HTMLButtonElement>(".yunai-question-option");
    buttons[0].click();
    buttons[2].click();
    element.querySelector<HTMLButtonElement>(".yunai-question-submit")!.click();
    await Promise.resolve();
    await Promise.resolve();
    expect(view.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
      payload: expect.objectContaining({
        answers: [{ id: "features", selected: ["A", "C"] }]
      })
    }));
  });

  it("审批卡片提交 allowed-once / rejected", async () => {
    const batch: DshQuestionState = {
      kind: "approval",
      callId: "approval-1",
      toolName: "bash",
      reason: "需要写入工作区文件",
      questions: []
    };
    const view = deps();
    const element = renderDshInteractionCards([batch], view);
    expect(element.textContent).toContain("bash");
    expect(element.textContent).toContain("需要写入工作区文件");
    const buttons = element.querySelectorAll<HTMLButtonElement>(".yunai-question-actions button");
    expect([...buttons].map((button) => button.textContent)).toEqual(["允许一次", "拒绝"]);
    expect(buttons[0].classList.contains("is-primary")).toBe(true);
    expect(buttons[1].classList.contains("is-primary")).toBe(false);
    buttons[0].click();
    await Promise.resolve();
    await Promise.resolve();
    expect(view.sendMessage).toHaveBeenCalledWith({
      type: "yunai:dshApproval",
      payload: { sessionId: "session-fallback", callId: "approval-1", decision: "allowed-once" }
    });
    expect(view.onAnswered).toHaveBeenCalledWith("approval-1", { decision: "allowed-once" });
  });

  it("未知交互保留原始 payload 且不抛错", () => {
    const batch: DshQuestionState = {
      kind: "future-form",
      callId: "future-1",
      questions: [],
      payload: { fields: [{ name: "project", type: "text" }], future: true }
    };
    const element = renderDshInteractionCards([batch], deps());
    expect(element.textContent).toContain("尚未识别的交互形式");
    expect(element.querySelector(".yunai-question-raw pre")?.textContent).toContain('"future": true');
  });
});
