import { afterEach, describe, expect, it, vi } from "vitest";
import { registerBrowserEntry } from "./browserEntry";

afterEach(() => vi.unstubAllGlobals());

function setup() {
  let installed: () => void = () => undefined;
  let clicked: (info: chrome.contextMenus.OnClickData, tab: chrome.tabs.Tab) => void = () => undefined;
  let consume: (message: unknown, sender: chrome.runtime.MessageSender, response: (value: unknown) => void) => boolean = () => false;
  const stored: Record<string, unknown> = {};
  const api = {
    runtime: { id: "test", onInstalled: { addListener: (listener: typeof installed) => { installed = listener; } }, onMessage: { addListener: (listener: typeof consume) => { consume = listener; } }, getURL: (path: string) => `chrome-extension://test/${path}` },
    contextMenus: { removeAll: vi.fn((done: () => void) => done()), create: vi.fn(), onClicked: { addListener: (listener: typeof clicked) => { clicked = listener; } } },
    storage: { session: {
      set: vi.fn(async (value: Record<string, unknown>) => { Object.assign(stored, value); }),
      get: vi.fn(async (key: string) => ({ [key]: stored[key] })),
      remove: vi.fn(async (key: string) => { delete stored[key]; })
    } },
    sidePanel: { open: vi.fn(async () => undefined) }, tabs: { create: vi.fn(async () => undefined) }
  };
  vi.stubGlobal("chrome", api); registerBrowserEntry();
  const request = (message: unknown, sender = { id: "test", url: "chrome-extension://test/popup.html" }) => new Promise((resolve) => consume(message, sender, resolve));
  return { api, stored, request, installed: () => installed(),
    consume: (draftId: string) => request({ type: "yunai:consumeSidePanelDraft", windowId: 9, draftId }, { id: "test", url: "chrome-extension://test/sidepanel.html" }),
    history: (conversationId: string) => request({ type: "yunai:queueSidePanelHistory", windowId: 9, conversationId }),
    click: (info: Partial<chrome.contextMenus.OnClickData>) => clicked(info as chrome.contextMenus.OnClickData, { id: 3, windowId: 9, title: "参考材料", url: "https://example.com/doc" } as chrome.tabs.Tab) };
}

describe("browser entry", () => {
  it("registers just three selection actions and a side panel entry", () => {
    const { api, installed } = setup(); installed();
    expect(api.contextMenus.create.mock.calls.map(([item]) => item.id)).toEqual(["yunai:sidePanel", "yunai:selection:summarize", "yunai:selection:explain", "yunai:selection:translate"]);
  });
  it("opens in the click handler and saves a bounded window-specific draft", async () => {
    const { api, click } = setup(); click({ menuItemId: "yunai:selection:summarize", selectionText: "字".repeat(65000), pageUrl: "https://example.com/?token=private" });
    await Promise.resolve();
    expect(api.sidePanel.open).toHaveBeenCalledWith({ windowId: 9 });
    const [saved] = api.storage.session.set.mock.calls[0] as unknown as [Record<string, { text: string; url: string; truncated: boolean }>];
    expect(saved["yunai:sidePanelDraft:9"].text).toHaveLength(64000);
    expect(saved["yunai:sidePanelDraft:9"].truncated).toBe(true);
    expect(saved["yunai:sidePanelDraft:9"].url).not.toContain("private");
    expect(api.sidePanel.open.mock.invocationCallOrder[0]).toBeLessThan(api.storage.session.set.mock.invocationCallOrder[0]);
  });
  it("opens pure chat without copying a page and ignores unrelated menu items", () => {
    const { api, click } = setup(); click({ menuItemId: "unrelated" });
    expect(api.sidePanel.open).not.toHaveBeenCalled();
    click({ menuItemId: "yunai:sidePanel" });
    expect(api.storage.session.set).not.toHaveBeenCalled();
  });
  it("consumes only the requested draft after queued menu writes", async () => {
    const env = setup(); env.stored["yunai:sidePanelDraft:9"] = { id: "older" };
    env.click({ menuItemId: "yunai:selection:summarize", selectionText: "新的选区" });
    await env.consume("older");
    expect((env.stored["yunai:sidePanelDraft:9"] as { text: string }).text).toBe("新的选区");
    expect(env.api.storage.session.remove).not.toHaveBeenCalled();
    const current = env.stored["yunai:sidePanelDraft:9"] as { id: string };
    await env.consume(current.id); expect(env.stored["yunai:sidePanelDraft:9"]).toBeUndefined();
  });
  it("queues history writes after a pending draft removal", async () => {
    const env = setup(); env.stored["yunai:sidePanelDraft:9"] = { id: "older" };
    let release = () => undefined;
    env.api.storage.session.remove.mockImplementationOnce((key) => new Promise<void>((resolve) => {
      release = () => { delete env.stored[key]; resolve(); };
    }));
    const consuming = env.consume("older");
    await vi.waitFor(() => expect(env.api.storage.session.remove).toHaveBeenCalled());
    const writing = env.history("history-new");
    await Promise.resolve();
    expect(env.api.storage.session.set).not.toHaveBeenCalled();
    release();
    await Promise.all([consuming, writing]);
    expect(env.stored["yunai:sidePanelDraft:9"]).toMatchObject({ conversationId: "history-new", text: "" });
    await env.consume("older");
    expect(env.stored["yunai:sidePanelDraft:9"]).toMatchObject({ conversationId: "history-new" });
  });
  it("rejects history writes from webpages and malformed requests", async () => {
    const env = setup();
    const message = { type: "yunai:queueSidePanelHistory", windowId: 9, conversationId: "history" };
    await expect(env.request(message, { id: "test", url: "https://example.com" })).resolves.toMatchObject({ ok: false });
    await expect(env.request({ ...message, conversationId: "" })).resolves.toMatchObject({ ok: false });
    await expect(env.request({ ...message, windowId: -1 })).resolves.toMatchObject({ ok: false });
    expect(env.api.storage.session.set).not.toHaveBeenCalled();
  });
  it("queues popup draft handoff with context files and autoSubmit flag", async () => {
    const env = setup();
    const res = await env.request({
      type: "yunai:queueSidePanelDraft",
      windowId: 9,
      question: "请总结这份预算表",
      action: "summarize",
      autoSubmit: true,
      contextFiles: [{ id: "f1", name: "预算.xlsx", path: "/docs/预算.xlsx", content: "Q4 预算 120 万" }]
    });
    expect(res).toMatchObject({ ok: true });
    expect(env.stored["yunai:sidePanelDraft:9"]).toMatchObject({
      question: "请总结这份预算表",
      action: "summarize",
      autoSubmit: true,
      fromPopup: true,
      contextFiles: [{ id: "f1", name: "预算.xlsx", content: "Q4 预算 120 万" }]
    });
  });
});
