import { allowedPage, ensurePageTools, sendToFrames } from "./pageTools";
import { HELP_DRAFT_KEY, HELP_KEY, parseHelpPackage, validateHelp, type HelpDraft, type SiteHelp } from "../shared/siteHelp";
let writes: Promise<unknown> = Promise.resolve();
export function registerSiteHelp(): void {
  chrome.webNavigation.onHistoryStateUpdated.addListener(details => {
    void chrome.tabs.sendMessage(details.tabId,{type:"yunai:help:reload"},{frameId:details.frameId}).catch(()=>undefined);
  });
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (!message?.type?.startsWith("yunai:help:")) return false;
    const operation = async () => {
      if (sender.id !== chrome.runtime.id) throw new Error("消息来源无效");
      const action = message.type.slice(11), data = message.payload || {};
      const extension = sender.url?.startsWith(chrome.runtime.getURL(""));
      if (action === "picked") {
        const draft = (await chrome.storage.session.get(HELP_DRAFT_KEY))[HELP_DRAFT_KEY] as HelpDraft | undefined;
        if (!draft || draft.tabId !== sender.tab?.id || data.target?.frameUrl !== sender.url) throw new Error("标注会话已结束");
        await allowedPage(sender.url!);
        draft.target = data.target; draft.page = sender.url;
        await chrome.storage.session.set({ [HELP_DRAFT_KEY]: draft });
        await sendToFrames(draft.tabId, { type: "yunai:help:stop" });
        if (draft.workbenchTabId) await chrome.tabs.update(draft.workbenchTabId, { active: true });
        return;
      }
      if (!extension) throw new Error("请在网页工具中管理说明");
      const storedEntries = (await chrome.storage.local.get(HELP_KEY))[HELP_KEY];
      const entries: SiteHelp[] = Array.isArray(storedEntries)
        ? storedEntries.flatMap((item: unknown) => { try { return [validateHelp(item)]; } catch { return []; } })
        : [];
      if (action === "state") return { entries, draft: (await chrome.storage.session.get(HELP_DRAFT_KEY))[HELP_DRAFT_KEY] };
      if (action === "preview") {
        const tabId = Number(data.tabId), frames = await chrome.webNavigation.getAllFrames({tabId}) || [];
        const results = await Promise.allSettled(frames.map(f => chrome.tabs.sendMessage(tabId,{type:"yunai:help:preview"},{frameId:f.frameId})));
        const responses = results.filter((r): r is PromiseFulfilledResult<any> => r.status === "fulfilled").map(r=>r.value);
        return { matched: responses.reduce((sum,r)=>sum+(r.matched?.length||0),0), missing: responses.flatMap(r=>r.missing||[]) };
      }
      if (action === "begin") {
        const tab = await chrome.tabs.get(Number(data.tabId)); await allowedPage(tab.url || "");
        await ensurePageTools(tab.id!);
        await chrome.storage.session.set({ [HELP_DRAFT_KEY]: { tabId: tab.id, workbenchTabId: sender.tab?.id } });
        await sendToFrames(tab.id!, { type: "yunai:page:stop" });
        await sendToFrames(tab.id!, { type: "yunai:help:pick" }); await chrome.tabs.update(tab.id!, { active: true }); return;
      }
      if (action === "save") {
        const value = validateHelp(data.entry); await allowedPage(value.page);
        const index = entries.findIndex(item => item.id === value.id);
        if (index >= 0) entries[index] = value; else entries.push(value);
      } else if (action === "import") {
        const imported = parseHelpPackage(String(data.text));
        for (const item of imported) {
          const existing = entries.find(e => e.id === item.id);
          if (existing?.source === "personal") throw new Error("配置包与个人说明 ID 冲突，请先调整 ID");
          if (existing) entries.splice(entries.indexOf(existing), 1, item); else entries.push(item);
        }
      } else if (action === "toggle") {
        const item = entries.find(e => e.id === data.id); if (item) item.enabled = !item.enabled;
      } else if (action === "delete") {
        const index = entries.findIndex(e => e.id === data.id); if (index >= 0) entries.splice(index, 1);
      } else throw new Error("未知说明操作");
      if (entries.length > 100) throw new Error("最多保存 100 条站点说明");
      await chrome.storage.local.set({ [HELP_KEY]: entries }); return;
    };
    const pending = writes.catch(() => undefined).then(operation); writes = pending;
    void pending.then(result => reply({ ok: true, result })).catch(error => reply({ ok: false, error: error instanceof Error ? error.message : String(error) }));
    return true;
  });
}
