// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, nextTick } from "vue";
import Popup from "./Popup.vue";

let unmount: (() => void) | null = null;

afterEach(() => {
  unmount?.();
  unmount = null;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function mountPopup(sendMessage: ReturnType<typeof vi.fn>, draft = "") {
  const storage = new Map<string, string>(draft ? [["yunai:popupAskDraft", draft]] : []);
  vi.stubGlobal("chrome", {
    runtime: { sendMessage, openOptionsPage: vi.fn(), getURL: (path: string) => `chrome-extension://test/${path}` },
    tabs: { create: vi.fn(async () => ({ id: 1 })) },
    windows: { getCurrent: vi.fn(async () => ({ id: 9 })) },
    sidePanel: { open: vi.fn(async () => undefined) },
    storage: {
      session: {
        get: vi.fn(async (key: string) => ({ [key]: storage.get(key) })),
        set: vi.fn(async (value: Record<string, string>) => { for (const [key, text] of Object.entries(value)) storage.set(key, text); }),
        remove: vi.fn(async (key: string) => { storage.delete(key); })
      }
    }
  });
  const container = document.createElement("div");
  document.body.append(container);
  const app = createApp(Popup);
  app.mount(container);
  unmount = () => app.unmount();
  await settle();
  return { container, storage };
}

async function settle() {
  await Promise.resolve();
  await Promise.resolve();
  await nextTick();
}

describe("popup experience", () => {
  it("opens the tools workspace directly", async () => {
    const { container } = await mountPopup(vi.fn(async () => ({ ok: true })));
    const button = Array.from(container.querySelectorAll<HTMLButtonElement>("button")).find(item => item.textContent?.includes("网页工具"))!;
    button.click();
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: "chrome-extension://test/tools.html" });
  });

  it("keeps the ask draft and searches only in search mode", async () => {
    const sendMessage = vi.fn(async (_message: { type: string }) => ({ ok: true, results: [] }));
    const { container, storage } = await mountPopup(sendMessage, "未完成的问题");
    expect(container.querySelectorAll(".command-hint")[1]?.textContent?.trim()).toBe("Enter 提问 · Shift+Enter 换行");
    const textarea = container.querySelector("textarea")!;
    expect(textarea.value).toBe("未完成的问题");
    const imeEnter = new KeyboardEvent("keydown", { key: "Enter", keyCode: 229, bubbles: true });
    textarea.dispatchEvent(imeEnter);
    expect(chrome.sidePanel.open).not.toHaveBeenCalled();
    textarea.value = "请解释这段内容";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 340));
    expect(storage.get("yunai:popupAskDraft")).toBe("请解释这段内容");
    expect(sendMessage).not.toHaveBeenCalled();

    const searchButton = [...container.querySelectorAll(".input-mode-switch button")].find((button) => button.textContent?.includes("找资料")) as HTMLButtonElement;
    searchButton.click();
    await settle();
    textarea.value = "接口文档";
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 280));
    expect(sendMessage.mock.calls.filter(([message]) => message.type === "yunai:searchNavigation")).toHaveLength(3);
    expect(storage.get("yunai:popupAskDraft")).toBe("请解释这段内容");
  });

  it("opens history preview and renames the selected conversation", async () => {
    const now = Date.now();
    const record = {
      id: "chat-preview", revision: 1, createdAt: now, updatedAt: now,
      title: "项目讨论", baseConversationText: "", contextLabel: "全新对话", contextPrivacy: "不读取网页",
      messages: [{ id: "m1", createdAt: now, role: "user", content: "项目进度如何", action: "custom", triggerSource: "toolbar", status: "done", sourceText: "" }]
    };
    const sendMessage = vi.fn(async (message: { type: string; payload?: { change?: { title?: string } } }) => {
      if (message.type === "yunai:searchConversations") return { ok: true, page: { items: [{ id: record.id, title: record.title, createdAt: now, updatedAt: now, turnCount: 0, snippet: "项目进度如何", favorite: false }], hasMore: false } };
      if (message.type === "yunai:getConversation") return { ok: true, record };
      if (message.type === "yunai:updateConversationMeta") return { ok: true, record: { ...record, title: message.payload?.change?.title ?? record.title } };
      return { ok: false };
    });
    const { container } = await mountPopup(sendMessage);
    (container.querySelector('[aria-label="查看历史对话"]') as HTMLButtonElement).click();
    await settle();
    (container.querySelector('[aria-label="预览对话：项目讨论"]') as HTMLButtonElement).click();
    await settle();
    expect(container.textContent).toContain("项目进度如何");
    (container.querySelector('[aria-label="重命名对话"]') as HTMLButtonElement).click();
    await nextTick();
    const input = container.querySelector('[aria-label="对话名称"]') as HTMLInputElement;
    input.value = "新名称";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    (container.querySelector(".history-preview-title button") as HTMLButtonElement).click();
    await settle();
    expect(sendMessage.mock.calls.some(([message]) => message.type === "yunai:updateConversationMeta" && message.payload?.change?.title === "新名称")).toBe(true);
    expect(container.querySelector(".history-preview-title")?.textContent).toContain("新名称");
  });

  it("opens the panel in the click handler and waits for queued history storage before closing", async () => {
    const record = { id: "history", title: "历史对话", messages: [], createdAt: 1, updatedAt: 1 };
    let saved: (response: { ok: boolean }) => void = () => undefined;
    const sendMessage = vi.fn(async (message: { type: string }) => {
      if (message.type === "yunai:searchConversations") return { ok: true, page: { items: [record], hasMore: false } };
      if (message.type === "yunai:getConversation") return { ok: true, record };
      if (message.type === "yunai:queueSidePanelHistory") return new Promise<{ ok: boolean }>((resolve) => { saved = resolve; });
      return { ok: false };
    });
    const close = vi.spyOn(window, "close").mockImplementation(() => undefined);
    const { container } = await mountPopup(sendMessage);
    (container.querySelector('[aria-label="查看历史对话"]') as HTMLButtonElement).click(); await settle();
    (container.querySelector('[aria-label="预览对话：历史对话"]') as HTMLButtonElement).click(); await settle();
    (container.querySelector('.history-continue') as HTMLButtonElement).click();
    expect(chrome.sidePanel.open).toHaveBeenCalledWith({ windowId: 9 });
    expect(sendMessage).toHaveBeenLastCalledWith({ type: "yunai:queueSidePanelHistory", windowId: 9, conversationId: "history" });
    expect(vi.mocked(chrome.sidePanel.open).mock.invocationCallOrder[0]).toBeLessThan(sendMessage.mock.invocationCallOrder.at(-1)!);
    expect(chrome.storage.session.set).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    saved({ ok: true });
    await vi.waitFor(() => expect(close).toHaveBeenCalledOnce());
  });
});
