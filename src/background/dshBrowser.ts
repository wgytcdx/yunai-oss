import { browserPageSource, DSH_BROWSER_REQUEST_TTL, DSH_BROWSER_TEXT_LIMIT, DSH_BROWSER_TOOL } from "../shared/dshBrowser";
import type { DshBrowserPage, DshBrowserPreview, DshBrowserReply, DshBrowserRuntimeMessage } from "../shared/dshBrowser";
import { getSettings, isDomainExcluded } from "../shared/settings";
import { normalizeDshEndpoint } from "../shared/dshService";
import type { AIStreamPortMessage, YunaiSettings } from "../shared/types";

interface PageIdentity { tabId: number; url: string; documentId: string }
interface PendingRead {
  owner: chrome.runtime.MessageSender;
  settings: YunaiSettings;
  signal: AbortSignal;
  sessionId: string;
  callId: string;
  clientId: string;
  expiresAt: number;
  pages: Map<number, PageIdentity>;
  preview?: DshBrowserPreview & { identity: PageIdentity };
  busy: boolean;
  finish: () => void;
}

const pendingReads = new Map<string, PendingRead>();

async function postResult(pending: PendingRead, result: unknown): Promise<void> {
  const response = await fetch(`${normalizeDshEndpoint(pending.settings.dshService.endpoint)}/browser/result`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${pending.settings.dshService.token.trim()}` },
    body: JSON.stringify({ clientId: pending.clientId, sessionId: pending.sessionId, callId: pending.callId, result }),
    signal: AbortSignal.any([pending.signal, AbortSignal.timeout(10000)])
  });
  const data = await response.json() as { ok?: boolean };
  if (!response.ok || data.ok !== true) throw new Error("DSH 未确认接收页面读取结果。");
}

export function createDshBrowserSession(
  settings: YunaiSettings,
  owner: chrome.runtime.MessageSender | undefined,
  signal: AbortSignal,
  emit: (message: AIStreamPortMessage) => void
): { clientId: string; receive: (data: unknown, sessionId: string) => void; close: () => void } | undefined {
  if (!settings.dshService.browserReadEnabled || !owner?.documentId || owner.id !== chrome.runtime.id) return undefined;
  const clientId = crypto.randomUUID();
  const requests = new Set<string>();
  const close = () => {
    for (const requestId of requests) pendingReads.get(requestId)?.finish();
    signal.removeEventListener("abort", close);
  };
  signal.addEventListener("abort", close, { once: true });
  return {
    clientId, close,
    receive(data, sessionId) {
      if (signal.aborted) throw new Error("页面读取请求已取消。");
      const input = data as Record<string, unknown> | null;
      if (!input || input.toolName !== DSH_BROWSER_TOOL || input.sessionId !== sessionId || !sessionId
        || typeof input.callId !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/u.test(input.callId)
        || Object.keys(input).some(key => !["sessionId", "callId", "toolName"].includes(key))) {
        throw new Error("DSH 浏览器工具请求无效。");
      }
      if ([...requests].some(id => pendingReads.get(id)?.callId === input.callId)) return;
      if (requests.size >= 3) throw new Error("等待确认的页面读取请求过多。");
      const requestId = crypto.randomUUID();
      const timer = globalThis.setTimeout(() => {
        const pending = pendingReads.get(requestId);
        if (!pending) return;
        pending.finish();
        void postResult(pending, { ok: false, error: "用户未在两分钟内授权读取。" }).catch(() => undefined);
      }, DSH_BROWSER_REQUEST_TTL);
      const pending: PendingRead = {
        owner, settings, signal, sessionId, callId: input.callId, clientId,
        expiresAt: Date.now() + DSH_BROWSER_REQUEST_TTL,
        pages: new Map(), busy: false,
        finish() { globalThis.clearTimeout(timer); pendingReads.delete(requestId); requests.delete(requestId); }
      };
      pendingReads.set(requestId, pending);
      requests.add(requestId);
      emit({ type: "interaction", batch: {
        kind: "browser-read", sessionId, callId: input.callId, questions: [], toolName: DSH_BROWSER_TOOL,
        payload: { requestId, service: "DSH Agent", endpoint: browserPageSource(settings.dshService.endpoint) }
      } });
    }
  };
}

async function currentIdentity(tabId: number): Promise<PageIdentity> {
  const [tab, frame] = await Promise.all([
    chrome.tabs.get(tabId), chrome.webNavigation.getFrame({ tabId, frameId: 0 })
  ]);
  if (!tab.url || !frame?.documentId || frame.url !== tab.url || tab.status === "loading") {
    throw new Error("页面正在变化，请重新选择并预览。");
  }
  browserPageSource(tab.url);
  return { tabId, url: tab.url, documentId: frame.documentId };
}

async function verifyPage(identity: PageIdentity, settings: YunaiSettings): Promise<void> {
  const current = await currentIdentity(identity.tabId);
  if (current.url !== identity.url || current.documentId !== identity.documentId) {
    throw new Error("页面已跳转或刷新，请重新选择并预览。");
  }
  if (isDomainExcluded(new URL(current.url).hostname, settings.excludedDomains)) throw new Error("该站点已被排除。");
}

export async function handleDshBrowserMessage(
  message: DshBrowserRuntimeMessage, sender: chrome.runtime.MessageSender
): Promise<DshBrowserReply> {
  const input = message.payload;
  const pending = pendingReads.get(input?.requestId);
  if (!pending || sender.id !== chrome.runtime.id || !sender.documentId || sender.documentId !== pending.owner.documentId
    || sender.tab?.id !== pending.owner.tab?.id || pending.signal.aborted || Date.now() >= pending.expiresAt) {
    throw new Error("读取授权已失效，请重新发起任务。");
  }
  if (pending.busy) throw new Error("页面读取操作正在处理。");
  pending.busy = true;
  try {
    const settings = await getSettings();
    if (settings.serviceMode !== "dsh" || !settings.dshService.browserReadEnabled
      || settings.dshService.endpoint !== pending.settings.dshService.endpoint || settings.dshService.token !== pending.settings.dshService.token) {
      pending.finish();
      throw new Error("DSH 设置已改变，请重新发起任务。");
    }
    if (input.operation === "list") {
      const extensionDocument = pending.owner.url?.startsWith(`chrome-extension://${chrome.runtime.id}/`) === true;
      const tabs = !extensionDocument && pending.owner.tab?.id !== undefined
        ? [await chrome.tabs.get(pending.owner.tab.id)]
        : await chrome.tabs.query(pending.owner.tab ? { windowId: pending.owner.tab.windowId } : { currentWindow: true });
      pending.pages.clear();
      pending.preview = undefined;
      const pages: DshBrowserPage[] = [];
      for (const tab of tabs) {
        if (tab.id === undefined || !tab.url || !/^https?:\/\//u.test(tab.url)
          || isDomainExcluded(new URL(tab.url).hostname, settings.excludedDomains)) continue;
        try {
          const identity = await currentIdentity(tab.id);
          pending.pages.set(tab.id, identity);
          pages.push({ id: tab.id, title: (tab.title || "未命名页面").slice(0, 200), url: browserPageSource(tab.url) });
        } catch { /* 正在跳转或受限的页面不列为可授权目标。 */ }
      }
      return { ok: true, pages };
    }
    if (input.operation === "preview") {
      pending.preview = undefined;
      const identity = pending.pages.get(input.tabId!);
      if (!identity) throw new Error("请从本次页面列表选择目标。");
      await verifyPage(identity, settings);
      const result = await chrome.tabs.sendMessage(identity.tabId, {
        type: "yunai:dshReadPage", payload: { expectedUrl: identity.url }
      }, { documentId: identity.documentId }) as { ok?: boolean; text?: string; title?: string };
      await verifyPage(identity, settings);
      if (!result?.ok || typeof result.text !== "string" || !result.text.trim()) throw new Error("该页面没有可读取的正文。");
      if (pending.signal.aborted || !pendingReads.has(input.requestId)) throw new Error("读取授权已失效。");
      const preview = {
        title: (typeof result.title === "string" ? result.title : "页面正文").slice(0, 200),
        url: browserPageSource(identity.url), text: result.text.slice(0, DSH_BROWSER_TEXT_LIMIT),
        truncated: result.text.length > DSH_BROWSER_TEXT_LIMIT
      };
      pending.preview = { ...preview, identity };
      return { ok: true, preview };
    }
    if (input.operation === "allow") {
      if (!pending.preview) throw new Error("请先选择页面并预览正文。");
      await verifyPage(pending.preview.identity, settings);
      if (pending.signal.aborted || !pendingReads.has(input.requestId) || Date.now() >= pending.expiresAt) throw new Error("读取授权已失效。");
      const { identity: _, ...preview } = pending.preview;
      await postResult(pending, { ok: true, ...preview, scope: "top-frame-readable-text" });
      pending.finish();
      return { ok: true };
    }
    if (input.operation === "reject") {
      await postResult(pending, { ok: false, error: "用户拒绝本次页面读取。" });
      pending.finish();
      return { ok: true };
    }
    throw new Error("不支持的浏览器工具操作。");
  } finally { pending.busy = false; }
}
