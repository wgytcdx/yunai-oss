// 内网功能 8：对话高级过滤（按动作/是否含文件/字数区间）
// 内网历史对话检索常需按动作（如只看“总结”）或按篇幅筛选，用于复盘同类事项。
import type { SelectionAction } from "../types";

export interface FilterableConversation {
  id: string;
  title: string;
  action?: SelectionAction;
  hasFiles?: boolean;
  charCount?: number;
}

export interface ConversationFilter {
  actions?: SelectionAction[];
  hasFiles?: boolean;
  minChars?: number;
  maxChars?: number;
}

export function filterConversations<T extends FilterableConversation>(
  items: T[],
  filter: ConversationFilter
): T[] {
  return items.filter((item) => {
    if (filter.actions?.length && (!item.action || !filter.actions.includes(item.action))) return false;
    if (filter.hasFiles !== undefined && Boolean(item.hasFiles) !== filter.hasFiles) return false;
    if (filter.minChars !== undefined && (item.charCount ?? 0) < filter.minChars) return false;
    if (filter.maxChars !== undefined && (item.charCount ?? 0) > filter.maxChars) return false;
    return true;
  });
}

export function isFilterEmpty(filter: ConversationFilter): boolean {
  return (
    !filter.actions?.length &&
    filter.hasFiles === undefined &&
    filter.minChars === undefined &&
    filter.maxChars === undefined
  );
}
