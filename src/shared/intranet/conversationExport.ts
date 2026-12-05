// 内网功能 6：对话导出增强（内网汇报用）
// 把对话导出为可粘贴到 OA 汇报 / WPS 的 Markdown：支持选轮次、附时间戳与来源。
import type { SelectionAction } from "../types";

export interface ExportableMessage {
  role: "user" | "assistant";
  content: string;
  createdAt?: number;
  action?: SelectionAction;
}

export interface ExportOptions {
  title?: string;
  sourceUrl?: string;
  messageIndexes?: number[];
  withTimestamps?: boolean;
  withSources?: boolean;
}

const ACTION_LABELS: Record<SelectionAction, string> = {
  explain: "解释",
  summarize: "总结",
  translate: "翻译",
  expand: "扩写",
  condense: "缩写",
  custom: "对话"
};

export function exportConversationMarkdown(messages: ExportableMessage[], options: ExportOptions = {}): string {
  const picked = options.messageIndexes?.length
    ? messages.filter((_, index) => options.messageIndexes!.includes(index))
    : messages;
  if (!picked.length) return "";

  const lines: string[] = [];
  lines.push(`# ${options.title?.trim() || "对话记录"}`, "");
  if (options.withSources) {
    lines.push(`- 导出时间：${formatTimestamp(Date.now())}`);
    if (options.sourceUrl) lines.push(`- 页面来源：${options.sourceUrl}`);
    lines.push("");
  }

  for (const message of picked) {
    const who = message.role === "user" ? "我" : "芋艿";
    const action = message.action ? `（${ACTION_LABELS[message.action]}）` : "";
    const stamp = options.withTimestamps && message.createdAt ? ` ${formatTimestamp(message.createdAt)}` : "";
    lines.push(`## ${who}${action}${stamp}`, "", message.content.trim(), "");
  }
  return lines.join("\n").trim();
}

export function formatTimestamp(value: number): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
