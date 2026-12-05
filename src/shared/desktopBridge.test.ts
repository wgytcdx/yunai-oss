import { afterEach, describe, expect, it, vi } from "vitest";
import { nativeDesktopRequest } from "./desktopBridge";

function fakeNativePort() {
  let receive: (message: unknown) => void = () => undefined;
  let requestId = "";
  const port = {
    onMessage: { addListener: (listener: (message: unknown) => void) => { receive = listener; } },
    onDisconnect: { addListener: () => undefined },
    postMessage: (request: { requestId: string }) => { requestId = request.requestId; },
    disconnect: vi.fn()
  };
  vi.stubGlobal("chrome", { runtime: { connectNative: () => port } });
  return { port, send: (message: unknown) => receive(message), id: () => requestId };
}

afterEach(() => vi.unstubAllGlobals());

describe("desktop native message chunks", () => {
  it("does not send a request after cancellation", async () => {
    const connectNative = vi.fn();
    vi.stubGlobal("chrome", { runtime: { connectNative } });
    const controller = new AbortController(); controller.abort();
    await expect(nativeDesktopRequest("ping", undefined, undefined, controller.signal)).rejects.toThrow("已取消");
    expect(connectNative).not.toHaveBeenCalled();
  });

  it("rejects a matching response with an unsupported protocol", async () => {
    const host = fakeNativePort();
    const pending = nativeDesktopRequest("ping");
    host.send({ protocolVersion: 2, requestId: host.id(), type: "result", payload: {} });
    await expect(pending).rejects.toThrow("协议不兼容");
  });

  it("reassembles a large UTF-8 result before resolving", async () => {
    const host = fakeNativePort();
    const pending = nativeDesktopRequest<{ text: string }>("getConversation");
    const bytes = new TextEncoder().encode(JSON.stringify({
      protocolVersion: 1, requestId: host.id(), type: "result", payload: { text: "中文".repeat(1000) }
    }));
    const midpoint = Math.floor(bytes.length / 2);
    const parts = [bytes.slice(0, midpoint), bytes.slice(midpoint)];
    for (const [index, part] of parts.entries()) {
      host.send({ protocolVersion: 1, requestId: host.id(), type: "chunk", payload: {
        index, total: parts.length, data: btoa(String.fromCharCode(...part))
      } });
    }
    expect((await pending).text).toBe("中文".repeat(1000));
    expect(host.port.disconnect).toHaveBeenCalledOnce();
  });

  it("rejects malformed chunk metadata", async () => {
    const host = fakeNativePort();
    const pending = nativeDesktopRequest("getUserSkills");
    host.send({ protocolVersion: 1, requestId: host.id(), type: "chunk", payload: {
      index: 3, total: 2, data: "YQ=="
    } });
    await expect(pending).rejects.toThrow("桌面消息分块无效");
  });
});
