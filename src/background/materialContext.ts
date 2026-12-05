import { getSettings, isDomainExcluded } from "../shared/settings";
import { normalizeCollectedPageTexts } from "../shared/pageText";
import { redactUrl } from "../shared/intranet/logRedact";
import type { ContextTab } from "../shared/materialContext";
import type { AssistantContextFile, MaterialContextRuntimeMessage } from "../shared/types";

const PAGE_LIMIT = 64000;

export async function listContextTabs(): Promise<ContextTab[]> {
  const settings = await getSettings();
  const tabs = await chrome.tabs.query({ currentWindow: true });
  return tabs.filter((tab) => tab.id !== undefined && /^https?:\/\//.test(tab.url ?? "") &&
    !isDomainExcluded(new URL(tab.url!).hostname, settings.excludedDomains))
    .map((tab) => ({ id: tab.id!, title: tab.title || "未命名页面", url: tab.url! }));
}

export async function collectContextTab(tabId: number, expectedUrl: string): Promise<AssistantContextFile> {
  if (!Number.isInteger(tabId) || typeof expectedUrl !== "string" || !/^https?:\/\//.test(expectedUrl)) throw new Error("请选择普通网页。");
  const tab = await chrome.tabs.get(tabId);
  if (tab.url !== expectedUrl) throw new Error("页面已跳转，请刷新列表并重新选择。");
  const settings = await getSettings();
  if (isDomainExcluded(new URL(expectedUrl).hostname, settings.excludedDomains)) throw new Error("此站点已被排除。");
  const frames = await chrome.webNavigation.getAllFrames({ tabId }) ?? [];
  const documentId = frames.find((frame) => frame.frameId === 0)?.documentId;
  if (!documentId) throw new Error("无法确认页面文档，请刷新页面后重试。");
  const results = await Promise.all(frames.filter((frame) => frame.documentId && /^https?:\/\//.test(frame.url) &&
    !isDomainExcluded(new URL(frame.url).hostname, settings.excludedDomains)).map(async (frame) => {
    try {
      const result = await chrome.tabs.sendMessage(tabId, { type: "yunai:collectFrameText" }, { documentId: frame.documentId }) as { text?: string };
      return typeof result?.text === "string" ? result.text : "";
    } catch { return ""; }
  }));
  if ((await chrome.tabs.get(tabId)).url !== expectedUrl) throw new Error("采集期间页面已跳转，请重新选择。");
  const currentFrames = await chrome.webNavigation.getAllFrames({ tabId }) ?? [];
  if (currentFrames.find((frame) => frame.frameId === 0)?.documentId !== documentId) {
    throw new Error("采集期间页面已刷新，请重新读取。");
  }
  const content = normalizeCollectedPageTexts(results, PAGE_LIMIT);
  if (!content) throw new Error("未读取到正文。请刷新页面并展开内容后重试；画布和受限框架可能无法读取。");
  return { id: `tab-${tabId}`, name: tab.title || "未命名页面", content, sourceUrl: redactUrl(expectedUrl),
    captureLimited: content.length >= PAGE_LIMIT || results.some((text) => text.length >= PAGE_LIMIT) };
}

export function registerMaterialContext(): void {
  chrome.runtime.onMessage.addListener((message: MaterialContextRuntimeMessage, sender, respond) => {
    if (!["yunai:listContextTabs", "yunai:collectContextTab"].includes(message.type)) return false;
    if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(""))) {
      respond({ ok: false, error: "请从扩展材料选择器读取页面。" });
      return false;
    }
    const task = message.type === "yunai:listContextTabs" ? listContextTabs().then((tabs) => ({ tabs }))
      : collectContextTab(message.payload?.tabId, message.payload?.url).then((file) => ({ file }));
    void task.then((result) => respond({ ok: true, ...result }))
      .catch((error: unknown) => respond({ ok: false, error: error instanceof Error ? error.message : "读取页面失败。" }));
    return true;
  });
}
