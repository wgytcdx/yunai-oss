// 内网功能 17：内网诊断报告增强
// 在现有诊断基础上，为内网部署补充：服务模式/地址可达性提示、存储用量、权限核对项。
import type { AIServiceMode, DiagnosticItem } from "../types";

export interface IntranetDiagnosticInput {
  serviceMode: AIServiceMode;
  serviceUrl: string;
  hasApiKey: boolean;
  excludedDomainCount: number;
  storageBytes?: number;
  requiredPermissions?: string[];
  grantedPermissions?: string[];
}

export function buildIntranetDiagnostics(input: IntranetDiagnosticInput): DiagnosticItem[] {
  const items: DiagnosticItem[] = [];

  items.push({
    key: "service-mode",
    label: "AI 服务模式",
    value: input.serviceMode === "internal" ? "企业服务" : input.serviceMode === "dsh" ? "DSH Agent" : "模型 API",
    description: "仅检查配置；不发起网络请求，不代表网关、模型或工具已通过连接验证。",
    status: "info"
  });

  let urlOk = false;
  try { urlOk = ["http:", "https:"].includes(new URL(input.serviceUrl).protocol); } catch { /* 下方展示格式错误。 */ }
  items.push({
    key: "service-url",
    label: "服务地址",
    value: input.serviceUrl || "（未填写）",
    description: urlOk ? "地址格式正常。" : "地址不是有效的 http(s) 链接，请检查。",
    status: input.serviceUrl ? (urlOk ? "success" : "error") : "warning"
  });

  if (input.serviceMode !== "internal") {
    items.push({
      key: "api-key",
      label: input.serviceMode === "dsh" ? "DSH Token" : "API 密钥",
      value: input.hasApiKey ? "已配置" : "未配置",
      description: input.hasApiKey ? "已配置，未检查凭据有效性。" : input.serviceMode === "dsh" ? "请配置网关 Token。" : "请核对模型接口是否要求凭据；部分内网部署无需密钥。",
      status: input.hasApiKey ? "success" : "warning"
    });
  }

  if (input.storageBytes !== undefined) {
    const mb = (input.storageBytes / 1024 / 1024).toFixed(1);
    items.push({
      key: "storage-usage",
      label: "本地存储用量",
      value: `${mb} MB`,
      description: Number(mb) > 40 ? "本地存储接近上限，建议清理历史对话或本地索引。" : "本地存储用量正常。",
      status: Number(mb) > 40 ? "warning" : "success"
    });
  }

  if (input.requiredPermissions) {
    const granted = new Set(input.grantedPermissions ?? []);
    const missing = input.requiredPermissions.filter((perm) => !granted.has(perm));
    items.push({
      key: "permissions",
      label: "扩展权限",
      value: missing.length ? `缺少：${missing.join("、")}` : "齐全",
      description: missing.length ? "缺少必要权限会影响相关功能，请在扩展详情中检查。" : "所需权限均已授予。",
      status: missing.length ? "warning" : "success"
    });
  }

  items.push({
    key: "excluded-domains",
    label: "站点排除规则",
    value: `${input.excludedDomainCount} 条`,
    description: input.excludedDomainCount > 0 ? "命中排除规则的域名不会注入悬浮 UI、划词采集和正文读取。" : "未设置站点排除规则。",
    status: "info"
  });

  return items;
}

export function countAbnormal(items: DiagnosticItem[]): number {
  return items.filter((item) => item.status === "error" || item.status === "warning").length;
}
