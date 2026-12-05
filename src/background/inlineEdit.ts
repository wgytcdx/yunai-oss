import { allowedPage, ensurePageTools, sendToFrames } from "./pageTools";
export function registerInlineEdit(): void {
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (!["yunai:inline:begin", "yunai:inline:picked"].includes(message?.type)) return false;
    void (async () => {
      if (message.type === "yunai:inline:picked") {
        if (sender.id !== chrome.runtime.id || !sender.tab?.id || !sender.url) throw new Error("来源无效");
        await allowedPage(sender.url);
        await sendToFrames(sender.tab.id, { type: "yunai:inline:stopPick" });
        return { ok: true };
      }
      if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(""))) throw new Error("请从网页工具开启页内改写。");
      const tab = await chrome.tabs.get(Number(message.payload?.tabId));
      await allowedPage(tab.url || ""); await ensurePageTools(tab.id!);
      await sendToFrames(tab.id!, { type: "yunai:page:stop" });
      await sendToFrames(tab.id!, { type: "yunai:inline:pick" });
      await chrome.tabs.update(tab.id!, { active: true });
      return { ok: true };
    })().then(reply).catch(error => reply({ ok: false, error: String(error.message || error) }));
    return true;
  });
}
