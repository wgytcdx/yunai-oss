import { createDshBrowserSession } from "./dshBrowser";
import { buildDshPromptRequest, normalizeDshEndpoint, parseDshSseBlock } from "../shared/dshService";
import { normalizeDshInteraction } from "../shared/dshInteraction";
import type { AIStreamPortMessage, AIStreamRequestMessage, YunaiSettings } from "../shared/types";

const MAX_DSH_RESPONSE_CHARS = 1_000_000;

export async function streamDshResponse(
  settings: YunaiSettings,
  payload: AIStreamRequestMessage,
  signal: AbortSignal,
  emit: (message: AIStreamPortMessage) => void,
  owner?: chrome.runtime.MessageSender
): Promise<{ responseText: string; statusCode: number }> {
  const request = buildDshPromptRequest(settings, payload);
  const browser = createDshBrowserSession(settings, owner, signal, emit);
  let sessionId = "";
  let requestRejected = false;
  let responseText = "";
  let ended = false;
  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    const response = await fetch(request.endpoint, {
      method: "POST", headers: request.headers, body: JSON.stringify({ ...request.body, ...(browser ? { browserClientId: browser.clientId } : {}) }), signal
    });
    if (!response.ok) {
      requestRejected = true;
      throw new Error(`DSH 网关请求失败：HTTP ${response.status}`);
    }
    if (!response.body) throw new Error("当前浏览器环境不支持流式响应读取。");
    reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const handleBlock = (block: string) => {
      const parsed = parseDshSseBlock(block);
      if (!parsed) return;
      const data = parsed.data && typeof parsed.data === "object" ? parsed.data as Record<string, unknown> : undefined;
      if (parsed.event === "heartbeat") {
        emit({ type: "heartbeat" });
      } else if (parsed.event === "session") {
        if (typeof data?.sessionId !== "string" || !data.sessionId.trim()) throw new Error("DSH 会话确认无效。");
        sessionId = data.sessionId.trim();
        emit({ type: "session", sessionId });
      } else if (parsed.event === "browser_read") {
        if (!browser) throw new Error("浏览器只读工具尚未启用。");
        browser.receive(data, sessionId);
      } else if (parsed.event === "thinking_done") {
        emit({ type: "thinkingDone" });
      } else if (parsed.event === "delta" && typeof data?.text === "string") {
        const remaining = MAX_DSH_RESPONSE_CHARS - responseText.length;
        if (remaining <= 0) throw new Error("DSH 回复超过 100 万字符上限。");
        const chunk = data.text.slice(0, remaining);
        responseText += chunk;
        emit({ type: "chunk", content: chunk });
        if (chunk.length < data.text.length) throw new Error("DSH 回复超过 100 万字符上限。");
      } else if (parsed.event === "replace" && typeof data?.text === "string") {
        responseText = data.text.slice(0, MAX_DSH_RESPONSE_CHARS);
        emit({ type: "replace", content: responseText });
        if (responseText.length < data.text.length) throw new Error("DSH 回复超过 100 万字符上限。");
      } else if (parsed.event === "tool" && data) {
        emit({ type: "tool", tool: {
          callId: typeof data.callId === "string" ? data.callId : undefined,
          name: typeof data.name === "string" ? data.name : undefined,
          args: typeof data.args === "string" ? data.args : data.args != null ? JSON.stringify(data.args) : undefined,
          status: data.status === "result" ? "result" : "call",
          result: typeof data.result === "string" ? data.result : undefined
        } });
      } else if ((parsed.event === "question" || parsed.event === "interaction" || parsed.event === "approval") && data) {
        const raw = parsed.event === "approval" && typeof data.kind !== "string"
          ? { ...data, kind: "approval" }
          : data;
        const batch = normalizeDshInteraction(raw, {
          sessionId,
          fallbackCallId: `dsh-${crypto.randomUUID()}`
        });
        if (batch) {
          const type = parsed.event === "approval" ? "approval" : parsed.event === "interaction" ? "interaction" : "question";
          emit({ type, batch });
        }
      } else if (parsed.event === "question_done" && typeof data?.callId === "string") {
        emit({ type: "questionDone", callId: data.callId });
      } else if (parsed.event === "error") {
        throw new Error(typeof data?.message === "string" ? data.message : "DSH 网关返回错误。");
      } else if (parsed.event === "done") {
        ended = true;
      }
    };
    while (!ended) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      // 在完整缓冲区中分隔事件，兼容 CRLF 被拆到两个网络分片的情况。
      const blocks = buffer.split(/\r?\n\r?\n/u);
      buffer = blocks.pop() ?? "";
      for (const block of blocks) {
        handleBlock(block);
        if (ended) break;
      }
      if (done) {
        if (!ended && buffer.trim()) handleBlock(buffer);
        break;
      }
    }
    if (signal.aborted) throw new Error("请求已中断。");
    if (!ended) throw new Error("DSH 连接中断，未收到任务完成确认。");
    return { responseText, statusCode: response.status };
  } catch (error) {
    let cancellation = requestRejected
      ? "本次请求被网关拒绝，未建立任务连接。"
      : "本次请求尚未收到会话确认，任务状态未知，请到 DSH 核对。";
    if (sessionId) {
      try {
        const response = await fetch(`${normalizeDshEndpoint(settings.dshService.endpoint)}/cancel`, {
          method: "POST", headers: request.headers, body: JSON.stringify({ sessionId }),
          signal: AbortSignal.timeout(10000)
        });
        const data = await response.json() as { ok?: boolean };
        if (!response.ok || data.ok !== true) throw new Error("取消未确认");
        cancellation = "DSH 已确认取消任务。";
      } catch {
        cancellation = "取消未确认，请到 DSH 核对任务状态。";
      }
    }
    throw new Error(`${signal.aborted ? "已中断回复接收。" : error instanceof Error ? error.message : "DSH 请求失败。"} ${cancellation}`);
  } finally {
    browser?.close();
    await reader?.cancel().catch(() => undefined);
  }
}
