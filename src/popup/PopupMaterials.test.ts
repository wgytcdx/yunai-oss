// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, nextTick } from "vue";
import Popup from "./Popup.vue";
import { mergeSettings } from "../shared/settings";

vi.mock("../shared/settings", async (original) => ({ ...await original<typeof import("../shared/settings")>(), getSettings: async () => mergeSettings() }));
vi.mock("../shared/desktopBridge", () => ({ isDesktopPaired: async () => false, desktopRequest: vi.fn() }));
let unmount: (() => void) | undefined;
afterEach(() => { unmount?.(); document.body.replaceChildren(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
async function settle() { for (let i = 0; i < 12; i++) await Promise.resolve(); await nextTick(); }
async function prepare() {
  const stored = { id: "history", title: "多页分析", messages: [{ id: "answer", createdAt: 1, role: "assistant", content: "其他页面的分析结果" }], createdAt: 1, extensionOnly: true };
  const sendMessage = vi.fn(async (message) => message.type === "yunai:searchConversations" ? { ok: true, page: { items: [{ ...stored, snippet: "分析结果", turnCount: 1 }], hasMore: false } } : { ok: true, record: stored });
  const open = vi.fn(async () => undefined); const set = vi.fn(async () => undefined);
  vi.stubGlobal("chrome", { runtime: { sendMessage, getURL: (path: string) => `chrome-extension://test/${path}` }, windows: { getCurrent: async () => ({ id: 5 }) }, sidePanel: { open }, storage: { local: { get: async () => ({}) }, session: { get: async () => ({}), set, remove: async () => undefined } } });
  vi.spyOn(window, "close").mockImplementation(() => undefined);
  const root = document.createElement("div"); document.body.append(root);
  const app = createApp(Popup); app.mount(root); unmount = () => app.unmount(); await settle();
  return { root, sendMessage, open, set };
}
describe("popup material routing", () => {
  it("opens the extension side panel without collecting or sending page/image data", async () => {
    const env = await prepare();
    expect(env.root.querySelector('input[type="file"]')).toBeNull();
    [...env.root.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent?.includes("在侧栏添加网页或图片"))!.click(); await settle();
    expect(env.open).toHaveBeenCalledWith({ windowId: 5 });
    expect(env.sendMessage).not.toHaveBeenCalled(); expect(env.set).not.toHaveBeenCalled();
  });
  it("resumes history by passing only its ID to the side panel", async () => {
    const env = await prepare();
    env.root.querySelector<HTMLButtonElement>('[aria-label="查看历史对话"]')!.click(); await settle();
    env.root.querySelector<HTMLButtonElement>(".history-card-main")!.click(); await settle();
    env.root.querySelector<HTMLButtonElement>(".history-continue")!.click(); await settle();
    expect(env.open).toHaveBeenCalledWith({ windowId: 5 });
    expect(env.sendMessage).toHaveBeenLastCalledWith({ type: "yunai:queueSidePanelHistory", windowId: 5, conversationId: "history" });
    expect(JSON.stringify(env.sendMessage.mock.calls)).not.toContain("其他页面的分析结果");
    expect(env.set).not.toHaveBeenCalled();
    expect(env.sendMessage.mock.calls.some(([message]) => message.type === "yunai:openAssistant")).toBe(false);
  });
});
