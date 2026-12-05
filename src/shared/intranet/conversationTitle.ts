// 内网功能 5：对话标题智能派生（内网工作流友好）
// 内网对话常以某一业务对象为单位（如“采购申请 PO-2026-031”），
// 这里在现有标题基础上补充：识别单号/流程编号、附上主要动作，生成更贴合的标题。
import type { SelectionAction } from "../types";

const ACTION_LABELS: Record<SelectionAction, string> = {
  explain: "解释",
  summarize: "总结",
  translate: "翻译",
  expand: "扩写",
  condense: "缩写",
  custom: "对话"
};

// 常见内网业务单号：PR/PO/REQ/OA/工单号 等。
const DOC_NO_PATTERN = /\b([A-Z]{1,6}-?\d{2,}[A-Z0-9-]*)\b/;

export interface TitleDeriveInput {
  action: SelectionAction;
  text: string;
}

export function deriveIntranetTitle(input: TitleDeriveInput): string {
  const label = ACTION_LABELS[input.action];
  const text = input.text.replace(/\s+/gu, " ").trim();
  if (!text) return `${label} · 未命名`;

  const docNo = text.match(DOC_NO_PATTERN)?.[1];
  const head = text.slice(0, 48);
  const base = docNo && !head.includes(docNo) ? `${docNo} · ${head}` : head;
  return `${label} · ${base.slice(0, 56)}`;
}

export function extractDocNumber(text: string): string | null {
  return text.match(DOC_NO_PATTERN)?.[1] ?? null;
}
