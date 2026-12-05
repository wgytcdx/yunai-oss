export interface PageTarget {
  selector: string; tag: string; label: string; text: string; frameUrl: string;
}
export interface ReplayStep { kind: "click" | "input"; target: PageTarget; value?: string; }
export interface MonitorDraft {
  tabId: number; entryUrl: string; mode: "live" | "replay"; steps: ReplayStep[];
  target?: PageTarget; baseline?: string; recording: boolean; workbenchTabId?: number;
}
export interface PageMonitor {
  id: string; name: string; entryUrl: string; mode: "live" | "replay"; tabId: number;
  target: PageTarget; steps: ReplayStep[]; identity: string; intervalMinutes: number;
  baseline: string; enabled: boolean; status: string; lastCheckAt?: number; lastChangeAt?: number;
  runToken?: string; runningAt?: number; runTabId?: number; failures: number;
}
export interface PageNotice { id: string; monitorId: string; name: string; at: number; before: string; after: string; read: boolean; }
export interface ToolsStore { monitors: PageMonitor[]; notices: PageNotice[]; }
export const TOOLS_KEY = "yunaiPageToolsV1";
export const DRAFT_KEY = "yunaiPageToolsDraft";
export const MONITOR_ALARM = "yunai:monitor:";
export const normalizeObservedText = (text: string): string => text.replace(/\s+/gu, " ").trim().slice(0, 24000);
export function pageUrl(raw: string): string {
  const url = new URL(raw);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) throw new Error("请选择普通 HTTP/HTTPS 页面。");
  return url.href;
}
export function sameDocument(a: string, b: string): boolean {
  try { return pageUrl(a) === pageUrl(b); } catch { return false; }
}
export function validateMonitor(draft: MonitorDraft, name: string, identity: string, interval: number): void {
  pageUrl(draft.entryUrl);
  if (!name.trim() || name.length > 80) throw new Error("请填写 1–80 字的名称。");
  if (!draft.target?.selector || !normalizeObservedText(draft.baseline ?? "")) throw new Error("请先选取有文字的关注区域。");
  if (draft.steps.length > 30) throw new Error("演示最多 30 步，请缩短打开路径。");
  if (draft.mode === "replay" && !identity.trim()) throw new Error("请填写流程编号或文档标题，用于核对打开的对象。");
  if (!Number.isInteger(interval) || interval < 1 || interval > 1440) throw new Error("检查间隔为 1–1440 分钟。");
}
export function observedChange(previous: string, next: string): boolean {
  return Boolean(normalizeObservedText(next)) && normalizeObservedText(previous) !== normalizeObservedText(next);
}
export function replayRisk(label: string, type: string): boolean {
  return type === "submit" || /提交|保存|删除|同意|拒绝|审批|确认支付|发送|购买|退出|注销|submit|delete|approve|reject|sign.out|purchase/iu.test(label);
}
