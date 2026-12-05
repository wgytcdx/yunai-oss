import type { ConversationRecord } from "./conversationHistory";
import type { OpenAssistantRuntimeMessage } from "./types";

export function requiresExtensionConversation(record: ConversationRecord | null | undefined): boolean {
  return Boolean(record?.extensionOnly || record?.messages.some((message) => message.imageName
    || message.sourceFiles?.some((file) => file.sourceUrl)
    || message.toolEvents?.some((event) => event.name === "yunai_read_page")));
}

export function assertPageConversation(record: ConversationRecord | null | undefined): void {
  if (requiresExtensionConversation(record)) throw new Error("此对话包含侧栏材料，请在浏览器侧栏中继续。");
}

export function assertPageAssistantPayload(payload: OpenAssistantRuntimeMessage["payload"]): void {
  if (payload.image || payload.contextFiles?.some((file) => file.sourceUrl)) {
    throw new Error("网页和图片材料请在浏览器侧栏中发送。");
  }
}
