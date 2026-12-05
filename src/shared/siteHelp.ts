import { pageUrl, type PageTarget } from "./pageTools";
export const HELP_KEY = "yunaiSiteHelpV1";
export const HELP_DRAFT_KEY = "yunaiSiteHelpDraft";
export interface SiteHelp {
  id: string; title: string; body: string; page: string; scope: "page" | "site"; target: PageTarget;
  source: "personal" | "organization"; author: string; version: string; updatedAt: number; enabled: boolean;
}
export interface HelpDraft { tabId: number; workbenchTabId?: number; target?: PageTarget; page?: string; }
export function helpApplies(entry: SiteHelp, url: string): boolean {
  try {
    const current = new URL(pageUrl(url)), saved = new URL(pageUrl(entry.page));
    return entry.enabled && current.origin === saved.origin &&
      (entry.scope === "site" || current.href === saved.href);
  } catch { return false; }
}
export function validateHelp(value: unknown): SiteHelp {
  if (!value || typeof value !== "object") throw new Error("说明格式无效");
  const item = value as SiteHelp;
  if (typeof item.id !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(item.id)) throw new Error("说明 ID 无效");
  if (typeof item.title !== "string" || !item.title.trim() || item.title.length > 80 ||
      typeof item.body !== "string" || !item.body.trim() || item.body.length > 4000) throw new Error("请填写标题（80 字内）和说明（4000 字内）");
  const page = pageUrl(item.page);
  if (!item.target || typeof item.target.selector !== "string" || item.target.selector.length > 2000 ||
      !item.target.selector || !/^[A-Z][A-Z0-9-]*$/.test(item.target.tag)) throw new Error("页面定位信息无效");
  if (new URL(pageUrl(item.target.frameUrl)).origin !== new URL(page).origin) throw new Error("说明与标注必须属于同一站点");
  return { id: item.id, title: item.title.trim(), body: item.body.trim(), page,
    scope: item.scope === "site" ? "site" : "page",
    target: { selector: item.target.selector, tag: item.target.tag, label: String(item.target.label || "").slice(0,160),
      text: "", frameUrl: item.target.frameUrl },
    source: item.source === "organization" ? "organization" : "personal",
    author: String(item.author || "").slice(0,80), version: String(item.version || "1").slice(0,40),
    updatedAt: Number.isFinite(item.updatedAt) ? item.updatedAt : Date.now(), enabled: item.enabled !== false };
}
export function parseHelpPackage(text: string): SiteHelp[] {
  if (new TextEncoder().encode(text).length > 512000) throw new Error("配置包不能超过 500KB");
  const value = JSON.parse(text);
  if (value.format !== "yunai-site-help" || value.version !== 1 || !Array.isArray(value.entries) || value.entries.length > 100) throw new Error("不是有效的芋艿站点说明配置包");
  const entries = value.entries.map((item: unknown) => validateHelp(item)) as SiteHelp[];
  if (new Set(entries.map(item => item.id)).size !== entries.length) throw new Error("配置包包含重复 ID");
  return entries.map(item => ({ ...item, source: "organization" }));
}
export function formatHelpPackage(entries: SiteHelp[]): string {
  return JSON.stringify({ format: "yunai-site-help", version: 1, entries: entries.map(validateHelp) }, null, 2);
}
