import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDshBrowserSession, handleDshBrowserMessage } from "./dshBrowser";
import { mergeSettings } from "../shared/settings";
import type { AIStreamPortMessage } from "../shared/types";
import type { DshBrowserRuntimeMessage } from "../shared/dshBrowser";

const settings = mergeSettings({ serviceMode: "dsh", dshService: { endpoint: "https://gateway.example/yunai", token: "test", browserReadEnabled: true } });
const owner = { id: "extension", documentId: "owner-document", url: "chrome-extension://extension/sidepanel.html" };
let url = "https://example.com/report?private=value#section";
let documentId = "page-document";
let text = "业务正文";
let controller: AbortController;
let requestId = "";
let activeSettings = settings;
let sendPage: ReturnType<typeof vi.fn>;
let fetcher: ReturnType<typeof vi.fn>;
let close: (() => void) | undefined;

function request(operation: DshBrowserRuntimeMessage["payload"]["operation"], tabId?: number, sender = owner) {
  return handleDshBrowserMessage({ type: "yunai:dshBrowser", payload: { requestId, operation, tabId } }, sender);
}
function openSession(sender: chrome.runtime.MessageSender = owner) {
  const session = createDshBrowserSession(settings, sender, controller.signal, (message: AIStreamPortMessage) => {
    if (message.type === "interaction") requestId = String(message.batch.payload?.requestId);
  })!;
  close = session.close;
  session.receive({ sessionId: "session-1", callId: "call-1", toolName: "yunai_read_page" }, "session-1");
  return session;
}

beforeEach(() => {
  controller = new AbortController();
  url = "https://example.com/report?private=value#section";
  documentId = "page-document";
  text = "业务正文";
  activeSettings = settings;
  fetcher = vi.fn(async () => Response.json({ ok: true }));
  sendPage = vi.fn(async () => ({ ok: true, title: "业务报告", text }));
  const tab = () => ({ id: 1, windowId: 8, title: "业务报告", url, status: "complete" });
  vi.stubGlobal("fetch", fetcher);
  vi.stubGlobal("chrome", {
    runtime: { id: "extension" },
    storage: { local: { get: vi.fn(async () => ({ yunaiSettings: activeSettings })) } },
    tabs: { get: vi.fn(async () => tab()), query: vi.fn(async () => [tab(), { id: 2, url: "chrome://settings" }]), sendMessage: sendPage },
    webNavigation: { getFrame: vi.fn(async () => ({ url, documentId })) }
  });
});
afterEach(() => { close?.(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("DSH 浏览器单次读取", () => {
  it("默认关闭，不在无归属文档的连接上建立读取能力", () => {
    expect(createDshBrowserSession(mergeSettings(), owner, controller.signal, vi.fn())).toBeUndefined();
    expect(createDshBrowserSession(settings, undefined, controller.signal, vi.fn())).toBeUndefined();
    expect(createDshBrowserSession(settings, { ...owner, id: "other" }, controller.signal, vi.fn())).toBeUndefined();
  });

  it("列表与预览留在本地，确认后仅发送预览文本和脱敏来源", async () => {
    openSession();
    expect(sendPage).not.toHaveBeenCalled();
    expect((await request("list")).pages).toEqual([{ id: 1, title: "业务报告", url: "https://example.com/report" }]);
    await expect(request("allow")).rejects.toThrow("先选择页面并预览");
    const preview = await request("preview", 1);
    expect(preview.preview?.text).toBe(text);
    expect(sendPage).toHaveBeenCalledWith(1, expect.objectContaining({ type: "yunai:dshReadPage" }), { documentId: "page-document" });
    expect(fetcher).not.toHaveBeenCalled();
    await request("allow");
    const body = JSON.parse(fetcher.mock.calls[0][1].body);
    expect(body).toMatchObject({ sessionId: "session-1", callId: "call-1", result: {
      ok: true, text: "业务正文", url: "https://example.com/report", scope: "top-frame-readable-text"
    } });
    expect(JSON.stringify(body)).not.toContain("private=value");
    await expect(request("allow")).rejects.toThrow("失效");
  });

  it("拒绝其他会话文档、未列出的标签和未知工具", async () => {
    const session = openSession();
    await expect(request("list", undefined, { ...owner, documentId: "other-document" })).rejects.toThrow("失效");
    await expect(request("preview", 7)).rejects.toThrow("本次页面列表");
    expect(() => session.receive({ sessionId: "session-2", callId: "x", toolName: "yunai_read_page" }, "session-1")).toThrow("无效");
    expect(() => session.receive({ sessionId: "session-1", callId: "x", toolName: "run_script" }, "session-1")).toThrow("无效");
    expect(() => session.receive({ sessionId: "session-1", callId: "x", toolName: "yunai_read_page", script: "alert(1)" }, "session-1")).toThrow("无效");
    expect(sendPage).not.toHaveBeenCalled();
  });

  it.each(["url", "document"])("预览后 %s 变化则不向网关发送", async (change) => {
    openSession();
    await request("list");
    await request("preview", 1);
    if (change === "url") url = "https://example.com/other";
    else documentId = "new-document";
    await expect(request("allow")).rejects.toThrow("跳转或刷新");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("正文限制 16000 字符并明确截断", async () => {
    openSession();
    text = "字".repeat(16001);
    await request("list");
    const preview = (await request("preview", 1)).preview!;
    expect(preview.text).toHaveLength(16000);
    expect(preview.truncated).toBe(true);
  });

  it("页内对话只能预览自己的页面，不能把其他页面正文暴露给宿主网页", async () => {
    const sender = { ...owner, url: "https://example.com/report", tab: { id: 1, windowId: 8 } as chrome.tabs.Tab };
    openSession(sender);
    await request("list", undefined, sender);
    expect(chrome.tabs.query).not.toHaveBeenCalled();
    await expect(request("preview", 2, sender)).rejects.toThrow("本次页面列表");
  });

  it("扩展页面带 sender.tab 时仍可在所属窗口选择业务页面", async () => {
    const sender = { ...owner, tab: { id: 3, windowId: 8 } as chrome.tabs.Tab };
    openSession(sender);
    expect((await request("list", undefined, sender)).pages).toHaveLength(1);
    expect(chrome.tabs.query).toHaveBeenCalledWith({ windowId: 8 });
    expect((await request("preview", 1, sender)).preview?.text).toBe("业务正文");
  });

  it("拒绝、取消和设置改变使旧授权不可用", async () => {
    openSession();
    await request("reject");
    expect(JSON.parse(fetcher.mock.calls[0][1].body).result.ok).toBe(false);
    await expect(request("list")).rejects.toThrow("失效");
    openSession();
    controller.abort();
    await expect(request("list")).rejects.toThrow("失效");
    controller = new AbortController();
    openSession();
    activeSettings = mergeSettings({ ...settings, dshService: { ...settings.dshService, browserReadEnabled: false } });
    await expect(request("list")).rejects.toThrow("设置已改变");
  });

  it("两分钟未确认会拒绝读取并清理授权", async () => {
    vi.useFakeTimers();
    openSession();
    await vi.advanceTimersByTimeAsync(120000);
    await expect(request("list")).rejects.toThrow("失效");
    expect(JSON.parse(fetcher.mock.calls[0][1].body).result.error).toContain("两分钟");
  });
});
