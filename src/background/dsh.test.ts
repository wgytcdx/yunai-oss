import { afterEach, describe, expect, it, vi } from "vitest";
import { mergeSettings } from "../shared/settings";
import { streamDshResponse } from "./dsh";
import { handleDshBrowserMessage } from "./dshBrowser";

const settings = mergeSettings({ serviceMode: "dsh", dshService: { token: "test-token" } });
const payload = { action: "custom" as const, selectedText: "示例材料" };
const encode = (text: string) => new TextEncoder().encode(text);
const event = (name: string, data: unknown) => `event: ${name}\r\ndata: ${JSON.stringify(data)}\r\n\r\n`;
const session = event("session", { sessionId: "session-test" });

function mockStream(chunks: string[], cancellation = true) {
  const fetcher = vi.fn(async (url: string) => url.endsWith("/cancel")
    ? Response.json({ ok: cancellation })
    : new Response(new ReadableStream({ start(controller) {
        for (const chunk of chunks) controller.enqueue(encode(chunk));
        controller.close();
      } })));
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

afterEach(() => vi.unstubAllGlobals());

describe("DSH 流式任务", () => {
  it.each([401, 403, 409, 503])("续聊请求被 HTTP %s 拒绝时不取消已有会话", async (status) => {
    const fetcher = vi.fn(async () => Response.json({ ok: false }, { status }));
    vi.stubGlobal("fetch", fetcher);
    await expect(streamDshResponse(settings, { ...payload, dshSessionId: "busy-session" }, new AbortController().signal, vi.fn()))
      .rejects.toThrow(`HTTP ${status} 本次请求被网关拒绝，未建立任务连接。`);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("收到会话确认前网络失败只报告状态未知，不取消请求载荷中的会话", async () => {
    const fetcher = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
    vi.stubGlobal("fetch", fetcher);
    await expect(streamDshResponse(settings, { ...payload, dshSessionId: "busy-session" }, new AbortController().signal, vi.fn()))
      .rejects.toThrow("尚未收到会话确认，任务状态未知");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("空会话确认不能授权取消已有会话", async () => {
    const fetcher = mockStream([event("session", { sessionId: "  " })]);
    await expect(streamDshResponse(settings, { ...payload, dshSessionId: "busy-session" }, new AbortController().signal, vi.fn()))
      .rejects.toThrow("会话确认无效");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("浏览器读取事件绑定当前流，结束后旧授权失效", async () => {
    vi.stubGlobal("chrome", { runtime: { id: "extension" } });
    const enabled = mergeSettings({ serviceMode: "dsh", dshService: { browserReadEnabled: true } });
    const owner = { id: "extension", documentId: "owner-document" };
    const fetcher = mockStream([session, event("browser_read", {
      sessionId: "session-test", callId: "read-1", toolName: "yunai_read_page"
    }), event("done", {})]);
    const emit = vi.fn();
    await streamDshResponse(enabled, payload, new AbortController().signal, emit, owner);
    const message = emit.mock.calls.map(([value]) => value).find(value => value.type === "interaction");
    expect(message.batch).toMatchObject({ kind: "browser-read", callId: "read-1", sessionId: "session-test" });
    const requestId = message.batch.payload.requestId;
    await expect(handleDshBrowserMessage({ type: "yunai:dshBrowser", payload: { requestId, operation: "list" } }, owner)).rejects.toThrow("失效");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("未启用浏览器工具时拒绝网关读取请求并取消任务", async () => {
    const fetcher = mockStream([session, event("browser_read", {
      sessionId: "session-test", callId: "read-1", toolName: "yunai_read_page"
    })]);
    await expect(streamDshResponse(settings, payload, new AbortController().signal, vi.fn())).rejects.toThrow("尚未启用");
    expect(fetcher.mock.calls[1][0]).toMatch(/\/cancel$/);
  });

  it("跨网络分片解析 CRLF、工具和提问，收到 done 后才完成", async () => {
    const text = session + event("heartbeat", {}) + event("tool", { callId: "t1", name: "read", status: "call" })
      + event("question", { callId: "q1", questions: [{ id: "q", question: "使用哪份材料？" }] })
      + event("question_done", { callId: "q1" }) + event("delta", { text: "处理完成" }) + event("done", {});
    const fetcher = mockStream([...text]);
    const emit = vi.fn();
    const result = await streamDshResponse(settings, payload, new AbortController().signal, emit);
    expect(result.responseText).toBe("处理完成");
    expect(emit.mock.calls.map(([message]) => message.type)).toEqual(["session", "heartbeat", "tool", "question", "questionDone", "chunk"]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("连接提前结束时报告失败并请求取消，保留已收到的文字事件", async () => {
    const fetcher = mockStream([session, event("delta", { text: "尚未完成" })]);
    const emit = vi.fn();
    await expect(streamDshResponse(settings, payload, new AbortController().signal, emit)).rejects.toThrow("未收到任务完成确认");
    expect(emit).toHaveBeenCalledWith({ type: "chunk", content: "尚未完成" });
    expect(fetcher.mock.calls[1][0]).toMatch(/\/cancel$/);
  });

  it("操作授权作为 approval 交互转发，不中断任务流", async () => {
    const fetcher = mockStream([
      session,
      event("approval", { callId: "approval-1", toolName: "bash", reason: "写入工作区文件", displayReason: "bash 请求写入权限" }),
      event("done", {})
    ]);
    const emit = vi.fn();
    await streamDshResponse(settings, payload, new AbortController().signal, emit);
    const approval = emit.mock.calls.map(([message]) => message).find((message) => message.type === "approval");
    expect(approval?.batch).toMatchObject({
      kind: "approval",
      callId: "approval-1",
      toolName: "bash",
      reason: "写入工作区文件",
      displayReason: "bash 请求写入权限"
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("解析网关 v2 interaction 事件并保留 detail 与未知字段", async () => {
    mockStream([
      session,
      event("interaction", {
        protocol: "dsh-interaction/1",
        sessionId: "session-test",
        interactionId: "call-q1",
        kind: "question",
        payload: {
          questions: [{ id: "q1", question: "请输入项目名", detail: "用于初始化配置", future: true }]
        }
      }),
      event("done", {})
    ]);
    const emit = vi.fn();
    await streamDshResponse(settings, payload, new AbortController().signal, emit);
    const interaction = emit.mock.calls.map(([message]) => message).find((message) => message.type === "interaction");
    expect(interaction?.batch).toMatchObject({ kind: "question", callId: "call-q1", protocol: "dsh-interaction/1" });
    expect(interaction?.batch.questions[0]).toMatchObject({ id: "q1", question: "请输入项目名", detail: "用于初始化配置", future: true });
  });

  it.each([true, false])("用户停止时向后端取消并如实报告确认结果：%s", async (acknowledged) => {
    const controller = new AbortController();
    const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/cancel")) {
        expect(init?.signal?.aborted).toBe(false);
        expect(JSON.parse(init?.body as string)).toEqual({ sessionId: "session-test" });
        return Response.json({ ok: acknowledged });
      }
      return new Response(new ReadableStream({ start(stream) {
        stream.enqueue(encode(session));
        controller.signal.addEventListener("abort", () => stream.error(new DOMException("aborted", "AbortError")));
      } }));
    });
    vi.stubGlobal("fetch", fetcher);
    await expect(streamDshResponse(settings, { ...payload, dshSessionId: "session-test" }, controller.signal, (message) => {
      if (message.type === "session") controller.abort();
    })).rejects.toThrow(acknowledged ? "DSH 已确认取消任务" : "取消未确认");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("收到会话编号前失败时不会猜测或取消别的会话", async () => {
    const fetcher = mockStream([event("error", { message: "服务暂不可用" })]);
    await expect(streamDshResponse(settings, { ...payload, dshSessionId: "busy-session" }, new AbortController().signal, vi.fn())).rejects.toThrow("尚未收到会话确认");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("支持逐片流式 delta、thinking_done 与工具前置 replace 重置", async () => {
    mockStream([
      session,
      event("thinking_done", {}),
      event("delta", { text: "先查文件…" }),
      event("replace", { text: "" }),
      event("tool", { callId: "t1", name: "bash", status: "call" }),
      event("tool", { callId: "t1", status: "result", result: "ok" }),
      event("delta", { text: "第一段，" }),
      event("delta", { text: "第二段。" }),
      event("done", {})
    ]);
    const emit = vi.fn();
    const result = await streamDshResponse(settings, payload, new AbortController().signal, emit);
    expect(result.responseText).toBe("第一段，第二段。");
    expect(emit.mock.calls.map(([msg]) => msg)).toEqual([
      { type: "session", sessionId: "session-test" },
      { type: "thinkingDone" },
      { type: "chunk", content: "先查文件…" },
      { type: "replace", content: "" },
      { type: "tool", tool: { callId: "t1", name: "bash", args: undefined, status: "call", result: undefined } },
      { type: "tool", tool: { callId: "t1", name: undefined, args: undefined, status: "result", result: "ok" } },
      { type: "chunk", content: "第一段，" },
      { type: "chunk", content: "第二段。" }
    ]);
  });
});
