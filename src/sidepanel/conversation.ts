import type { ConversationRecord } from "../shared/conversationHistory";
import { buildAssistantFileContext } from "../shared/assistantContext";
import type { AssistantContextFile, AIStreamRequestMessage, SelectionAction } from "../shared/types";

export function emptyConversation(): ConversationRecord {
  const now = Date.now();
  return {
    id: crypto.randomUUID(), revision: 0, createdAt: now, updatedAt: now,
    extensionOnly: true, title: "新对话", baseConversationText: "", contextLabel: "未添加网页材料", contextPrivacy: "不读取网页", messages: []
  };
}

export function sidePanelMaterialLimit(record: ConversationRecord): number {
  return record.messages.length ? 8000 : 12000;
}

export function sidePanelRequest(record: ConversationRecord, question: string, material: string, action: SelectionAction, files: AssistantContextFile[] = [], dsh = Boolean(record.dshSessionId)): AIStreamRequestMessage {
  if (dsh && record.messages.length) return {
    action: "custom", selectedText: question.trim(), dshSessionId: record.dshSessionId
  };
  const source = files.length ? buildAssistantFileContext(files, sidePanelMaterialLimit(record)) : material.trim();
  if (!record.messages.length) return {
    action, selectedText: source || question.trim(), ...(source && question.trim() ? { userQuestion: question.trim() } : {})
  };
  const history = record.messages.filter((message) => message.content.trim())
    .map((message) => `${message.role === "user" ? "用户" : "AI"}：${message.content}`).join("\n\n");
  const baseLimit = history.length > 4000 ? 4000 : 8000;
  const base = files.length ? source : record.baseConversationText.slice(0, baseLimit);
  const remaining = Math.max(0, 12000 - base.length - 10);
  return {
    action: "custom", selectedText: [base, history && remaining ? `对话历史：\n${history.slice(-remaining)}` : ""].filter(Boolean).join("\n\n"),
    userQuestion: question.trim(), dshSessionId: record.dshSessionId
  };
}
