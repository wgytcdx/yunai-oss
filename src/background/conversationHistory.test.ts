import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { executeHistoryRequest, registerConversationHistory } from "./conversationHistory";
import { assertPageAssistantPayload } from "../shared/conversationAccess";
import type { ConversationRecord } from "../shared/conversationHistory";

const mocks = vi.hoisted(() => ({ get: vi.fn(), save: vi.fn(), search: vi.fn(), meta: vi.fn(), paired: vi.fn(), native: vi.fn() }));
vi.mock("../shared/conversationHistory", () => ({ getConversation: mocks.get, saveConversation: mocks.save, searchConversations: mocks.search, updateConversationMeta: mocks.meta }));
vi.mock("../shared/desktopBridge", () => ({ isDesktopPaired: mocks.paired, nativeDesktopRequest: mocks.native }));
const page = { id: "ext", url: "https://page.example" };
const extension = { id: "ext", url: "chrome-extension://ext/sidepanel.html" };
const record = (): ConversationRecord => ({ id: "conversation", revision: 1, createdAt: 1, updatedAt: 1, title: "历史", contextLabel: "", contextPrivacy: "", baseConversationText: "", messages: [{ id: "answer", role: "assistant", content: "跨页分析结果", sourceText: "", action: "custom", triggerSource: "toolbar", status: "done", createdAt: 1 }] });
beforeEach(() => {
  for (const fn of Object.values(mocks)) fn.mockReset();
  mocks.paired.mockResolvedValue(false);
  mocks.get.mockResolvedValue(record());
  vi.stubGlobal("chrome", { runtime: { id: "ext", getURL: (path: string) => `chrome-extension://ext/${path}`, onMessage: { addListener: vi.fn() } } });
});
afterEach(() => vi.unstubAllGlobals());

describe("conversation page boundary", () => {
  it("redacts image echoes before sending a saved conversation to the paired desktop", async () => {
    const image = "data:image/png;base64,iVBORw0KGgo=";
    const input = record();
    input.messages[0] = { ...input.messages[0], content: `HTTP 400: invalid ${image}`, imageName: "材料.png",
      sourceFiles: [{ id: "file", name: "说明.txt", content: "完整材料正文" }] };
    const result = { id: input.id, revision: 2, forked: false };
    mocks.paired.mockResolvedValue(true);
    mocks.native.mockResolvedValueOnce(record()).mockResolvedValueOnce(result);

    await expect(executeHistoryRequest({ type: "yunai:saveConversation", payload: { record: input, expectedRevision: 1 } }, extension))
      .resolves.toEqual(result);
    expect(mocks.native).toHaveBeenLastCalledWith("saveConversation", { expectedRevision: 1, record: {
      ...input, extensionOnly: true, messages: [{ ...input.messages[0], content: "HTTP 400: invalid [图片数据已省略]" }]
    } });
    expect(mocks.save).not.toHaveBeenCalled();
    expect(input.messages[0].content).toContain(image);
  });

  it.each(["flag", "web", "image", "dsh"])("blocks %s history for page senders, including desktop results", async (kind) => {
    const stored = record();
    if (kind === "flag") stored.extensionOnly = true;
    if (kind === "web") stored.messages[0].sourceFiles = [{ id: "t", name: "网页", content: "另一个页面", sourceUrl: "https://other.example" }];
    if (kind === "image") stored.messages[0].imageName = "图.png";
    if (kind === "dsh") stored.messages[0].toolEvents = [{ name: "yunai_read_page", status: "call" }];
    for (const paired of [false, true]) {
      mocks.paired.mockResolvedValue(paired); mocks.get.mockResolvedValue(stored); mocks.native.mockResolvedValue(stored);
      await expect(executeHistoryRequest({ type: "yunai:getConversation", payload: { id: stored.id } }, page)).rejects.toThrow("侧栏");
      await expect(executeHistoryRequest({ type: "yunai:getConversation", payload: { id: stored.id } }, extension)).resolves.toEqual(stored);
    }
  });
  it("preserves the boundary when a saved record omits its previous flag", async () => {
    const stored = { ...record(), extensionOnly: true };
    mocks.get.mockResolvedValue(stored);
    await expect(executeHistoryRequest({ type: "yunai:saveConversation", payload: { record: record(), expectedRevision: 1 } }, page)).rejects.toThrow("侧栏");
    expect(mocks.save).not.toHaveBeenCalled();
    await executeHistoryRequest({ type: "yunai:saveConversation", payload: { record: record(), expectedRevision: 1 } }, extension);
    expect(mocks.save).toHaveBeenCalledWith(expect.objectContaining({ extensionOnly: true }), 1);
    mocks.paired.mockResolvedValue(true); mocks.native.mockResolvedValue(stored);
    await executeHistoryRequest({ type: "yunai:saveConversation", payload: { record: record(), expectedRevision: 1 } }, extension);
    expect(mocks.native).toHaveBeenLastCalledWith("saveConversation", expect.objectContaining({ record: expect.objectContaining({ extensionOnly: true }) }));
  });
  it("keeps ordinary file history readable and blocks page search and metadata responses", async () => {
    const ordinary = record(); ordinary.messages[0].sourceFiles = [{ id: "file", name: "文件.txt", content: "文件内容" }];
    mocks.get.mockResolvedValue(ordinary);
    await expect(executeHistoryRequest({ type: "yunai:getConversation", payload: { id: ordinary.id } }, page)).resolves.toEqual(ordinary);
    await expect(executeHistoryRequest({ type: "yunai:searchConversations", payload: {} }, page)).rejects.toThrow("扩展页面");
    await expect(executeHistoryRequest({ type: "yunai:updateConversationMeta", payload: { id: ordinary.id, change: { type: "favorite", favorite: true } } }, page)).rejects.toThrow("扩展页面");
    expect(mocks.search).not.toHaveBeenCalled(); expect(mocks.meta).not.toHaveBeenCalled();
  });
  it("returns an error without the protected record through the runtime listener", async () => {
    mocks.get.mockResolvedValue({ ...record(), extensionOnly: true }); registerConversationHistory();
    const listener = vi.mocked(chrome.runtime.onMessage.addListener).mock.calls[0][0];
    const response = vi.fn();
    expect(listener({ type: "yunai:getConversation", payload: { id: "conversation" } }, page, response)).toBe(true);
    await vi.waitFor(() => expect(response).toHaveBeenCalledWith({ ok: false, error: expect.stringContaining("侧栏") }));
    expect(JSON.stringify(response.mock.calls)).not.toContain("跨页分析结果");
  });
  it("rejects page-assistant image/web payloads while retaining ordinary file input", () => {
    const payload = { source: "toolbar" as const, mode: "chat" as const };
    expect(() => assertPageAssistantPayload({ ...payload, contextFiles: [{ id: "x", name: "页面", content: "跨页", sourceUrl: "https://other.example" }] })).toThrow("侧栏");
    expect(() => assertPageAssistantPayload({ ...payload, image: { name: "图", dataUrl: "data:image/png;base64,test", recipient: "service" } })).toThrow("侧栏");
    expect(() => assertPageAssistantPayload({ ...payload, contextFiles: [{ id: "x", name: "file", content: "文件" }] })).not.toThrow();
  });
});
