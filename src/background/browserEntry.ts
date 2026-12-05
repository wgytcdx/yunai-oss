import { SIDE_PANEL_ACTIONS, sidePanelDraftKey, type SidePanelDraft } from "../shared/browserEntry";
import { redactUrl } from "../shared/intranet/logRedact";

export function registerBrowserEntry(): void {
  let draftQueue = Promise.resolve();
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!["yunai:consumeSidePanelDraft", "yunai:queueSidePanelHistory", "yunai:queueSidePanelDraft"].includes(message?.type)) return false;
    const history = message.type === "yunai:queueSidePanelHistory";
    const popupDraft = message.type === "yunai:queueSidePanelDraft";
    if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(history || popupDraft ? "popup.html" : "sidepanel.html")) ||
        !Number.isInteger(message.windowId) || message.windowId < 0 ||
        (history ? typeof message.conversationId !== "string" || !message.conversationId : !popupDraft && typeof message.draftId !== "string")) {
      sendResponse({ ok: false, error: "选区草稿来源无效。" }); return false;
    }
    // 选区、历史草稿写入与消费共用队列，防止新草稿在读取和删除之间被覆盖。
    draftQueue = draftQueue.then(async () => {
      const key = sidePanelDraftKey(message.windowId);
      if (history) {
        const draft: SidePanelDraft = {
          id: crypto.randomUUID(), conversationId: message.conversationId,
          action: "custom", text: "", title: "历史对话", url: "", truncated: false
        };
        await chrome.storage.session.set({ [key]: draft });
      } else if (popupDraft) {
        const draft: SidePanelDraft = {
          id: crypto.randomUUID(),
          action: message.action || "custom",
          text: "",
          title: "工具栏提问草稿",
          url: "",
          truncated: false,
          question: typeof message.question === "string" ? message.question.slice(0, 12000) : "",
          contextFiles: Array.isArray(message.contextFiles) ? message.contextFiles.slice(0, 10) : [],
          autoSubmit: message.autoSubmit === true,
          fromPopup: true
        };
        await chrome.storage.session.set({ [key]: draft });
      } else {
        const stored = await chrome.storage.session.get(key);
        if ((stored[key] as SidePanelDraft | undefined)?.id === message.draftId) await chrome.storage.session.remove(key);
      }
      sendResponse({ ok: true });
    }).catch(() => { sendResponse({ ok: false, error: "无法更新选区草稿，请重试。" }); });
    return true;
  });
  chrome.runtime.onInstalled.addListener(() => {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({ id: "yunai:sidePanel", title: "打开芋艿侧栏", contexts: ["page", "selection", "action"] });
      for (const action of SIDE_PANEL_ACTIONS) {
        chrome.contextMenus.create({
          id: `yunai:selection:${action.id}`,
          title: `${action.label}选中文字…`,
          contexts: ["selection"]
        });
      }
    });
  });
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    const action = SIDE_PANEL_ACTIONS.find((item) => info.menuItemId === `yunai:selection:${item.id}`);
    if ((!action && info.menuItemId !== "yunai:sidePanel") || tab?.windowId === undefined) return;
    // open 必须在用户点击事件内调用，不能等待存储完成后再打开。
    const opening = chrome.sidePanel.open({ windowId: tab.windowId });
    if (action && info.selectionText?.trim()) {
      const text = info.selectionText.trim();
      const draft: SidePanelDraft = {
        id: crypto.randomUUID(), action: action.id, text: text.slice(0, 64000),
        title: tab.title || "选中文字", url: redactUrl(info.frameUrl || info.pageUrl || tab.url || ""),
        truncated: text.length > 64000
      };
      const key = sidePanelDraftKey(tab.windowId);
      draftQueue = draftQueue.then(() => chrome.storage.session.set({ [key]: draft }))
        .catch(() => { console.warn("芋艿选区草稿保存失败。"); });
    }
    void opening.catch(() => chrome.tabs.create({ url: chrome.runtime.getURL(`sidepanel.html?windowId=${tab.windowId}`) }));
  });
}
