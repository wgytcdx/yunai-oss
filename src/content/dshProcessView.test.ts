// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { renderDshProcess } from "./dshProcessView";
import { mergeToolEvent } from "../shared/dshProcess";
import type { DshToolEvent } from "../shared/types";

function bashCall(callId: string): DshToolEvent {
  return { callId, name: "bash", args: '{"command":"pwd"}', status: "call" };
}

function bashResult(callId: string): DshToolEvent {
  return { callId, status: "result", result: "/workspace/yunai" };
}

describe("DSH 过程区渲染", () => {
  it("完成后默认折叠，只展示标题与活动摘要", () => {
    const element = renderDshProcess({
      id: "message-1",
      status: "done",
      processDurationMs: 92_000,
      toolEvents: [...mergeToolEvent([bashCall("1")], { ...bashResult("1"), name: undefined, args: undefined }), { callId: "2", name: "read", args: "{\"file_path\":\"README.md\"}", status: "call" }],
      dshQuestions: [{ callId: "q1", questions: [{ id: "confirm", question: "继续？" }] }]
    }, new Map());

    expect(element).toBeTruthy();
    expect(element!.tagName).toBe("DETAILS");
    expect(element!.open).toBe(false);
    expect(element!.querySelector(".yunai-process-title")?.textContent).toBe("已完成，用时 1 分 32 秒");
    expect(element!.querySelector(".yunai-process-meta")?.textContent).toBe("2 个步骤 · 执行命令，读取文件，向用户提问");
    expect(element!.querySelectorAll(".yunai-tool-row")).toHaveLength(2);
    const row = element!.querySelector(".yunai-tool-row")!;
    expect(row.querySelector("summary")?.textContent).toBe("执行命令pwd");
    expect(row.querySelectorAll("pre")[1].textContent).toBe(bashResult("1").result);
  });

  it("流式与失败状态保持展开", () => {
    const streaming = renderDshProcess({
      id: "message-1",
      status: "streaming",
      toolEvents: [bashCall("1")]
    }, new Map());
    const failed = renderDshProcess({
      id: "message-2",
      status: "error",
      toolEvents: [bashCall("1")]
    }, new Map());

    expect(streaming!.open).toBe(true);
    expect(failed!.open).toBe(true);
    expect(failed!.querySelector(".yunai-process-title")?.textContent).toBe("处理失败");
  });

  it("保留用户手动展开的状态", () => {
    const openState = new Map<string, boolean>();
    const first = renderDshProcess({ id: "message-1", status: "done", toolEvents: [bashCall("1")] }, openState);
    first!.open = true;
    first!.dispatchEvent(new Event("toggle"));

    const second = renderDshProcess({ id: "message-1", status: "done", toolEvents: [bashCall("1")] }, openState);
    expect(second!.open).toBe(true);
  });

  it("没有过程数据时不渲染", () => {
    expect(renderDshProcess({ id: "message-1", status: "done" }, new Map())).toBeNull();
  });

  it("重渲染过程列表时保留单条工具详情的展开状态", () => {
    const openState = new Map<string, boolean>();
    const first = renderDshProcess({ id: "message-1", status: "streaming", toolEvents: [bashCall("call-1")] }, openState)!;
    const detail = first.querySelector<HTMLDetailsElement>(".yunai-tool-detail")!;
    detail.open = true;
    detail.dispatchEvent(new Event("toggle"));

    const second = renderDshProcess({
      id: "message-1",
      status: "streaming",
      toolEvents: [...mergeToolEvent([bashCall("call-1")], { ...bashResult("call-1"), name: undefined, args: undefined })]
    }, openState)!;
    expect(second.querySelector<HTMLDetailsElement>(".yunai-tool-detail")?.open).toBe(true);
  });
});
