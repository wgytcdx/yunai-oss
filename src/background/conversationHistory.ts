import { getConversation, saveConversation, searchConversations, updateConversationMeta } from "../shared/conversationHistory";
import type { ConversationRecord } from "../shared/conversationHistory";
import { assertPageConversation, requiresExtensionConversation } from "../shared/conversationAccess";
import { isDesktopPaired, nativeDesktopRequest } from "../shared/desktopBridge";
import { stripImageData } from "../shared/materialContext";
import type { RuntimeMessage } from "../shared/types";

export type HistoryRuntimeMessage = Extract<RuntimeMessage, { type: "yunai:getConversation" | "yunai:saveConversation" | "yunai:searchConversations" | "yunai:updateConversationMeta" }>;
export const HISTORY_OPERATIONS = ["getConversation", "saveConversation", "searchConversations", "updateConversationMeta"];

export async function readHistoryRecord(id: string): Promise<ConversationRecord | null> {
  return await isDesktopPaired() ? nativeDesktopRequest("getConversation", { id }) : getConversation(id);
}

export async function executeHistoryRequest(message: HistoryRuntimeMessage, sender: chrome.runtime.MessageSender): Promise<unknown> {
  if (sender.id !== chrome.runtime.id) throw new Error("历史对话来源无效。");
  const extensionPage = Boolean(sender.url?.startsWith(chrome.runtime.getURL("")));
  if (!extensionPage && ["yunai:searchConversations", "yunai:updateConversationMeta"].includes(message.type)) {
    throw new Error("请在扩展页面管理历史对话。");
  }
  if (message.type === "yunai:getConversation") {
    const record = await readHistoryRecord(message.payload.id);
    if (!extensionPage) assertPageConversation(record);
    return record;
  }
  const paired = await isDesktopPaired();
  if (message.type === "yunai:saveConversation") {
    const previous = await readHistoryRecord(message.payload.record.id);
    if (!extensionPage) {
      assertPageConversation(previous);
      assertPageConversation(message.payload.record);
    }
    const record = stripImageData({ ...message.payload.record,
      extensionOnly: requiresExtensionConversation(previous) || requiresExtensionConversation(message.payload.record) }) as ConversationRecord;
    return paired ? nativeDesktopRequest("saveConversation", { ...message.payload, record })
      : saveConversation(record, message.payload.expectedRevision);
  }
  if (message.type === "yunai:searchConversations") return paired
    ? nativeDesktopRequest("searchConversations", message.payload) : searchConversations(message.payload);
  return paired ? nativeDesktopRequest("updateConversationMeta", message.payload)
    : updateConversationMeta(message.payload.id, message.payload.change);
}

export function registerConversationHistory(): void {
  chrome.runtime.onMessage.addListener((message: HistoryRuntimeMessage, sender, respond) => {
    if (!HISTORY_OPERATIONS.some((operation) => message.type === `yunai:${operation}`)) return false;
    void executeHistoryRequest(message, sender).then((result) => respond({ ok: true,
      [message.type === "yunai:saveConversation" ? "result" : message.type === "yunai:searchConversations" ? "page" : "record"]: result
    })).catch((cause: unknown) => respond({ ok: false, error: cause instanceof Error ? cause.message : "历史对话操作失败。" }));
    return true;
  });
}
