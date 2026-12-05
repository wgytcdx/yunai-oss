import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { collectContextTab, listContextTabs, registerMaterialContext } from "./materialContext";

vi.mock("../shared/settings", () => ({ getSettings: async () => ({ excludedDomains: ["excluded.example"] }), isDomainExcluded: (host: string, domains: string[]) => domains.includes(host) }));

const page = { id: 8, title: "制度", url: "https://docs.example/policy?token=private" };
const sendMessage = vi.fn();
const get = vi.fn();
const addListener = vi.fn();
const getAllFrames = vi.fn();
const frames = [
  { frameId: 0, documentId: "document-main", url: page.url },
  { frameId: 1, documentId: "document-child", url: "https://docs.example/frame" },
  { frameId: 2, documentId: "document-excluded", url: "https://excluded.example/frame" }
];

beforeEach(() => {
  sendMessage.mockReset().mockImplementation(async (_id, _message, options) => ({ text: options.documentId === "document-main" ? "页面正文" : "框架正文" }));
  get.mockReset().mockResolvedValue(page);
  addListener.mockReset();
  getAllFrames.mockReset().mockResolvedValue(frames);
  vi.stubGlobal("chrome", {
    tabs: { query: vi.fn(async () => [page, { id: 9, url: "chrome://settings" }, { id: 10, url: "https://excluded.example" }]), get, sendMessage },
    webNavigation: { getAllFrames },
    runtime: { id: "test", getURL: (path: string) => `chrome-extension://test/${path}`, onMessage: { addListener } }
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("explicit tab context collection", () => {
  it("lists ordinary permitted tabs without reading their contents", async () => {
    expect(await listContextTabs()).toEqual([page]);
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("reads only the chosen page and allowed frames, and redacts source credentials", async () => {
    const file = await collectContextTab(8, page.url);
    expect(file.content).toBe("页面正文\n框架正文");
    expect(file.sourceUrl).not.toContain("private");
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(sendMessage.mock.calls.every(([id]) => id === 8)).toBe(true);
    expect(sendMessage.mock.calls.map(([, , target]) => target)).toEqual([{ documentId: "document-main" }, { documentId: "document-child" }]);
  });

  it("rejects stale selection before and after reading", async () => {
    await expect(collectContextTab(8, "https://docs.example/old")).rejects.toThrow("已跳转");
    expect(sendMessage).not.toHaveBeenCalled();
    get.mockResolvedValueOnce(page).mockResolvedValueOnce({ ...page, url: "https://docs.example/new" });
    await expect(collectContextTab(8, page.url)).rejects.toThrow("采集期间");
  });

  it("reports empty or inaccessible content and marks acquisition truncation", async () => {
    sendMessage.mockRejectedValue(new Error("No receiver"));
    await expect(collectContextTab(8, page.url)).rejects.toThrow("未读取到正文");
    sendMessage.mockResolvedValue({ text: "字".repeat(64000) });
    expect((await collectContextTab(8, page.url)).captureLimited).toBe(true);
  });

  it("rejects same-URL reloads by checking the top document after collection", async () => {
    getAllFrames.mockResolvedValueOnce(frames).mockResolvedValueOnce([{ ...frames[0], documentId: "reloaded-main" }]);
    await expect(collectContextTab(8, page.url)).rejects.toThrow("页面已刷新");
    expect(sendMessage.mock.calls[0][2]).toEqual({ documentId: "document-main" });
  });

  it("does not broadcast when document identity is unavailable", async () => {
    getAllFrames.mockResolvedValue([{ frameId: 0, url: page.url }]);
    await expect(collectContextTab(8, page.url)).rejects.toThrow("无法确认页面文档");
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it("does not allow content-script or foreign senders to enumerate other pages", () => {
    registerMaterialContext();
    const listener = addListener.mock.calls[0][0];
    const response = vi.fn();
    expect(listener({ type: "yunai:listContextTabs" }, { id: "test", url: "https://docs.example" }, response)).toBe(false);
    expect(response).toHaveBeenCalledWith(expect.objectContaining({ ok: false }));
    expect(chrome.tabs.query).not.toHaveBeenCalled();
  });
});
