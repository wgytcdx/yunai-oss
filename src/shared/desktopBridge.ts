export const DESKTOP_PAIR_KEY = "yunaiDesktopPaired";
export const DESKTOP_HOST_NAME = "com.yunai.desktop";

type BridgeReply = {
  protocolVersion: number;
  requestId: string;
  type: "result" | "event" | "error" | "chunk";
  payload?: unknown;
};

export async function isDesktopPaired(): Promise<boolean> {
  const result = await chrome.storage.local.get(DESKTOP_PAIR_KEY);
  return result[DESKTOP_PAIR_KEY] === true;
}

export function nativeDesktopRequest<T>(
  type: string,
  payload?: unknown,
  onEvent?: (event: unknown) => void,
  signal?: AbortSignal
): Promise<T> {
  if (signal?.aborted) return Promise.reject(new Error("请求已取消。"));
  return new Promise<T>((resolve, reject) => {
    const requestId = crypto.randomUUID().replace(/-/g, "");
    const port = chrome.runtime.connectNative(DESKTOP_HOST_NAME);
    let done = false;
    let chunkTotal = 0;
    const chunks: string[] = [];
    const timeout = globalThis.setTimeout(() => finish(new Error("桌面版响应超时。")), onEvent ? 120000 : 20000);
    const abort = () => finish(new Error("请求已取消。"));
    signal?.addEventListener("abort", abort, { once: true });
    function finish(error?: Error, value?: T): void {
      if (done) return;
      done = true;
      globalThis.clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      port.disconnect();
      if (error) reject(error); else resolve(value as T);
    }
    function receive(reply: BridgeReply): void {
      if (!reply || reply.requestId !== requestId) return;
      if (reply.protocolVersion !== 1) { finish(new Error("桌面桥接协议不兼容，请更新桌面版。")); return; }
      if (reply.type === "chunk") {
        const part = reply.payload as { index?: number; total?: number; data?: string } | undefined;
        if (!part || !Number.isInteger(part.index) || !Number.isInteger(part.total) ||
            part.total! < 1 || part.total! > 64 || part.index! < 0 || part.index! >= part.total! ||
            typeof part.data !== "string" || part.data.length > 600000 ||
            (chunkTotal !== 0 && chunkTotal !== part.total)) {
          finish(new Error("桌面消息分块无效。")); return;
        }
        chunkTotal = part.total!;
        chunks[part.index!] = part.data;
        if (chunks.filter(Boolean).length === chunkTotal) {
          try {
            const parts = chunks.map((chunk) => Uint8Array.from(atob(chunk), (character) => character.charCodeAt(0)));
            const bytes = new Uint8Array(parts.reduce((length, item) => length + item.length, 0));
            let offset = 0;
            for (const item of parts) { bytes.set(item, offset); offset += item.length; }
            receive(JSON.parse(new TextDecoder().decode(bytes)) as BridgeReply);
          } catch { finish(new Error("桌面消息重组失败。")); }
        }
        return;
      }
      if (reply.type === "event") onEvent?.(reply.payload);
      else if (reply.type === "error") finish(new Error((reply.payload as { message?: string })?.message || "桌面桥接失败。"));
      else if (reply.type === "result") finish(undefined, reply.payload as T);
      else finish(new Error("桌面消息类型无效。"));
    }
    port.onMessage.addListener(receive);
    port.onDisconnect.addListener(() => {
      if (!done) finish(new Error(chrome.runtime.lastError?.message || "桌面版未连接。"));
    });
    port.postMessage({ protocolVersion: 1, requestId, type, payload });
  });
}

export async function desktopRequest<T>(type: string, payload?: unknown): Promise<T> {
  if (typeof window === "undefined") return nativeDesktopRequest<T>(type, payload);
  const response = await chrome.runtime.sendMessage({ type: "yunai:desktopBridge", payload: { operation: type, data: payload } }) as
    { ok: boolean; result?: T; error?: string };
  if (!response?.ok) throw new Error(response?.error || "桌面版未连接。");
  return response.result as T;
}
