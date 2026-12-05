// 内网功能 1：提示词模板变量
// 让六个动作的提示词支持 {{title}} / {{domain}} / {{date}} / {{action}} 等变量，
// 便于内网人员为 OA、WPS、内网 Git 等站点定制带上下文的标准提示词。
export interface PromptTemplateContext {
  title?: string;
  domain?: string;
  date?: number | string;
  action?: string;
  source?: string;
}

export const PROMPT_TEMPLATE_VARIABLES = ["title", "domain", "date", "action", "source"] as const;
export type PromptTemplateVariable = (typeof PROMPT_TEMPLATE_VARIABLES)[number];

const PLACEHOLDER = /\{\{\s*([a-zA-Z_]+)\s*\}\}/g;

export function renderPromptTemplate(template: string, context: PromptTemplateContext): string {
  if (!template) return "";
  return template.replace(PLACEHOLDER, (raw, name: string) => {
    if (!isSupportedVariable(name)) return raw;
    return formatVariable(name, context);
  });
}

export function isSupportedVariable(name: string): name is PromptTemplateVariable {
  return (PROMPT_TEMPLATE_VARIABLES as readonly string[]).includes(name);
}

export function listPromptTemplateVariables(template: string): PromptTemplateVariable[] {
  const found = new Set<PromptTemplateVariable>();
  for (const match of template.matchAll(PLACEHOLDER)) {
    if (isSupportedVariable(match[1])) found.add(match[1]);
  }
  return [...found];
}

export function isEmptyTemplate(template: string): boolean {
  return !template || !template.trim();
}

function formatVariable(name: PromptTemplateVariable, context: PromptTemplateContext): string {
  switch (name) {
    case "title":
      return (context.title ?? "").trim();
    case "domain":
      return (context.domain ?? "").trim();
    case "date":
      return formatDate(context.date);
    case "action":
      return (context.action ?? "").trim();
    case "source":
      return (context.source ?? "").trim();
    default:
      return "";
  }
}

function formatDate(value: number | string | undefined): string {
  if (value === undefined) return "";
  const date = typeof value === "number" ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return typeof value === "string" ? value : "";
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
