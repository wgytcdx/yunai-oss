// 内网功能 10：站点级动作偏好
// 内网不同系统默认用法不同：OA 常“总结”、WPS 常“解释”、内网 Git 常“自定义”。
// 按域名记忆默认动作与常用提示词，进入站点时自动选用。
import type { SelectionAction } from "../types";

const ACTION_IDS: SelectionAction[] = ["explain", "summarize", "translate", "expand", "condense", "custom"];

export interface SiteActionPreference {
  hostname: string;
  defaultAction: SelectionAction;
  promptOverride?: string;
}

export function normalizeHostname(raw: string): string {
  return raw.trim().toLowerCase().replace(/^https?:\/\//, "").split(/[/?#]/, 1)[0].replace(/:\d+$/, "");
}

export function isSelectionAction(value: string): value is SelectionAction {
  return (ACTION_IDS as string[]).includes(value);
}

export function resolveSitePreference(
  preferences: SiteActionPreference[],
  hostname: string
): SiteActionPreference | null {
  const target = normalizeHostname(hostname);
  // 支持子域匹配：配置 oa.example.com 可匹配 a.oa.example.com
  let best: SiteActionPreference | null = null;
  for (const pref of preferences) {
    const host = normalizeHostname(pref.hostname);
    if (target === host || target.endsWith(`.${host}`)) {
      if (!best || host.length > normalizeHostname(best.hostname).length) best = pref;
    }
  }
  return best;
}

export function upsertSitePreference(
  preferences: SiteActionPreference[],
  next: SiteActionPreference
): SiteActionPreference[] {
  if (!isSelectionAction(next.defaultAction)) throw new Error("默认动作不合法。");
  const host = normalizeHostname(next.hostname);
  if (!host) throw new Error("站点域名不能为空。");
  if (!/^[a-z0-9.-]+$/i.test(host) || host.startsWith(".") || host.endsWith(".") || host.includes("..")) throw new Error("站点域名不合法。");
  const normalized = { ...next, hostname: host };
  const rest = preferences.filter((pref) => normalizeHostname(pref.hostname) !== host);
  return [normalized, ...rest];
}

export function normalizeSitePreferences(value: unknown): SiteActionPreference[] {
  let preferences: SiteActionPreference[] = [];
  if (!Array.isArray(value)) return preferences;
  for (const item of value) {
    if (!item || typeof item !== "object" || typeof item.hostname !== "string" || !isSelectionAction(item.defaultAction)) continue;
    try { preferences = upsertSitePreference(preferences, { hostname: item.hostname, defaultAction: item.defaultAction }); }
    catch { /* 忽略损坏的导入条目，保留其他有效偏好。 */ }
  }
  return preferences;
}
