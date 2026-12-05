import { countIntranetFeatures } from "./intranet/featureCatalog";

export const PAGE_TOOL_ENTRIES = [
  { id: "monitor", title: "状态关注", description: "关注页面文字变化，或演示 OA 打开路径后定时检查，在消息列表查看前后变化。" },
  { id: "help", title: "站点小问号", description: "为字段、按钮和段落添加就地说明，维护并导入、导出站点说明配置包。" },
  { id: "incident", title: "故障现场", description: "复现问题时记录操作与异常，按需截图，核对后导出故障报告。" },
  { id: "inline", title: "页内改写", description: "在原页面预览文字修改，逐处采纳后回填，支持撤回；沿用上方 AI 服务配置。" },
  { id: "transfer", title: "字段搬运", description: "从来源页选取字段，指定目标并预览后回填，支持撤回与常用字段映射。" },
  { id: "intranet", title: "能力增强", description: "查看模块接入状态并运行本地示例；演示不会修改实际配置。" }
] as const;

export type PageToolId = typeof PAGE_TOOL_ENTRIES[number]["id"];

export const INTRANET_TOOL_ID: PageToolId = "intranet";

export function pageToolFromSearch(search: string): PageToolId {
  const id = new URLSearchParams(search).get("tool");
  return PAGE_TOOL_ENTRIES.find(entry => entry.id === id)?.id ?? "monitor";
}

export function pageToolUrl(id: PageToolId): string {
  const url = new URL("tools.html", window.location.href);
  url.searchParams.set("tool", id);
  return url.href;
}

export function pageToolBadge(id: PageToolId): string {
  return id === INTRANET_TOOL_ID ? `${countIntranetFeatures()} 项` : "";
}
