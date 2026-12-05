// 配置持久化：完整配置快照的模型与纯函数。
// 目标：扩展以「加载未打包」方式升级后，API 配置、提示词、用户 Skill、
// 站点说明、状态关注、字段映射等无需重新调整。
import type { ConversationRecord } from "./conversationHistory";

export const CONFIG_BACKUP_SCHEMA = "yunai-config-backup";
export const CONFIG_BACKUP_VERSION = 1;
export const CONFIG_BACKUP_STORAGE_KEY = "yunaiConfigBackupV1";
export const CONFIG_BACKUP_PREFS_KEY = "yunaiConfigBackupPrefsV1";
export const CONFIG_REDACTED_SECRET = "__KEEP_EXISTING__";

export type ConfigSectionId =
  | "settings"
  | "userSkills"
  | "siteHelp"
  | "pageTools"
  | "fieldMappings"
  | "recentTasks"
  | "navigationIndex"
  | "debugLogs"
  | "skillTasks";

export interface ConfigSectionDefinition {
  id: ConfigSectionId;
  label: string;
  storageKeys: string[];
  description: string;
}

export const CONFIG_SECTIONS: ConfigSectionDefinition[] = [
  {
    id: "settings",
    label: "AI 服务与系统设置",
    storageKeys: ["yunaiSettings"],
    description: "企业/自建服务地址、协议、模型、API 密钥、六个动作提示词、窗口模式、站点排除与调试设置。"
  },
  {
    id: "userSkills",
    label: "自定义 Skill",
    storageKeys: ["yunaiUserSkills"],
    description: "通过设置页创建或导入的用户 Skill（含脚本、说明与调度配置）。"
  },
  {
    id: "siteHelp",
    label: "站点小问号",
    storageKeys: ["yunaiSiteHelpV1"],
    description: "已维护或导入的站点说明条目。"
  },
  {
    id: "pageTools",
    label: "网页工具配置",
    storageKeys: ["yunaiPageToolsV1"],
    description: "状态关注项与变化提醒列表。"
  },
  {
    id: "fieldMappings",
    label: "字段搬运映射",
    storageKeys: ["yunaiFieldMappingsV1"],
    description: "跨系统字段搬运的常用映射模板。"
  },
  {
    id: "recentTasks",
    label: "最近任务",
    storageKeys: ["yunaiRecentTasks"],
    description: "迷你助手的最近任务记录。"
  },
  {
    id: "navigationIndex",
    label: "本地索引元数据",
    storageKeys: ["yunaiUrlFolderResults", "yunaiUrlFolderMeta", "yunaiLocalFolderResults", "yunaiLocalFolderMeta"],
    description: "已授权的 URL 文件夹与本地文件夹索引、文件类型统计。"
  },
  {
    id: "debugLogs",
    label: "调试日志",
    storageKeys: ["yunaiDebugLogs"],
    description: "设置页的请求调试日志（默认导出时可选）。"
  },
  {
    id: "skillTasks",
    label: "Skill 定时任务",
    storageKeys: ["yunaiBuiltInSkillTasks"],
    description: "定时刷新登录态等内置 Skill 的周期任务状态。"
  }
];

export interface ConfigSnapshot {
  schema: typeof CONFIG_BACKUP_SCHEMA;
  version: number;
  createdAt: number;
  appVersion: string;
  extensionId?: string;
  includeSecrets: boolean;
  autoSnapshot?: boolean;
  data: Partial<Record<ConfigSectionId, Record<string, unknown>>>;
  conversations?: ConversationRecord[];
}

export interface ConfigSectionSummary {
  id: ConfigSectionId;
  label: string;
  count: number;
  bytes: number;
  included: boolean;
}

export interface ConfigSnapshotSummary {
  createdAt: number;
  appVersion: string;
  includeSecrets: boolean;
  totalBytes: number;
  sections: ConfigSectionSummary[];
  conversationCount: number;
  conversationBytes: number;
}

export interface BuildSnapshotOptions {
  includeSecrets?: boolean;
  conversations?: ConversationRecord[];
  appVersion?: string;
  extensionId?: string;
  autoSnapshot?: boolean;
}

export function buildConfigSnapshot(
  data: Partial<Record<ConfigSectionId, Record<string, unknown>>>,
  options: BuildSnapshotOptions = {}
): ConfigSnapshot {
  const includeSecrets = Boolean(options.includeSecrets);
  const cleaned: Partial<Record<ConfigSectionId, Record<string, unknown>>> = {};
  for (const section of CONFIG_SECTIONS) {
    const value = data[section.id];
    if (!value) continue;
    cleaned[section.id] = (includeSecrets ? clone(value) : redactSecrets(clone(value))) as Record<string, unknown>;
  }
  return {
    schema: CONFIG_BACKUP_SCHEMA,
    version: CONFIG_BACKUP_VERSION,
    createdAt: Date.now(),
    appVersion: options.appVersion ?? "",
    extensionId: options.extensionId,
    includeSecrets,
    autoSnapshot: options.autoSnapshot,
    data: cleaned,
    ...(options.conversations ? { conversations: options.conversations } : {})
  };
}

export function validateConfigSnapshot(value: unknown): { ok: boolean; error?: string } {
  if (!isRecord(value)) return { ok: false, error: "配置文件内容不是对象。" };
  if (value.schema !== CONFIG_BACKUP_SCHEMA) return { ok: false, error: "不是芋艿配置备份文件。" };
  if (typeof value.version !== "number" || value.version > CONFIG_BACKUP_VERSION) {
    return { ok: false, error: `备份版本不受支持（文件版本 ${String(value.version)}）。` };
  }
  if (!isRecord(value.data)) return { ok: false, error: "备份缺少配置内容。" };
  const data = value.data;
  const sections = Object.keys(data);
  if (!sections.length) return { ok: false, error: "备份没有任何配置项。" };
  if (sections.some((id) => !CONFIG_SECTIONS.some((section) => section.id === id))) {
    return { ok: false, error: "备份包含无法识别的配置分区。" };
  }
  if (sections.some((id) => !isRecord(data[id]))) {
    return { ok: false, error: "备份配置分区格式无效。" };
  }
  return { ok: true };
}

export function summarizeConfigSnapshot(snapshot: ConfigSnapshot): ConfigSnapshotSummary {
  const sections = CONFIG_SECTIONS.map((section) => {
    const value = snapshot.data[section.id];
    return {
      id: section.id,
      label: section.label,
      count: value ? countSectionValue(section.id, value) : 0,
      bytes: value ? estimateBytes(value) : 0,
      included: Boolean(value)
    };
  });
  const conversations = snapshot.conversations ?? [];
  return {
    createdAt: snapshot.createdAt,
    appVersion: snapshot.appVersion,
    includeSecrets: snapshot.includeSecrets,
    totalBytes: estimateBytes(snapshot),
    sections,
    conversationCount: conversations.length,
    conversationBytes: estimateBytes(conversations)
  };
}

export function countSectionValue(id: ConfigSectionId, value: Record<string, unknown>): number {
  switch (id) {
    case "settings": {
      const prompts = isRecord(value.yunaiSettings) && isRecord((value.yunaiSettings as Record<string, unknown>).internalService)
        ? ((value.yunaiSettings as Record<string, unknown>).internalService as Record<string, unknown>).prompts
        : undefined;
      return isRecord(prompts) ? Object.keys(prompts).length : 1;
    }
    case "userSkills":
    case "siteHelp":
    case "debugLogs":
    case "skillTasks":
      return firstArrayLength(value);
    case "pageTools": {
      const store = value.yunaiPageToolsV1;
      if (!isRecord(store)) return 0;
      return (Array.isArray(store.monitors) ? store.monitors.length : 0) + (Array.isArray(store.notices) ? store.notices.length : 0);
    }
    case "fieldMappings": {
      const map = value.yunaiFieldMappingsV1;
      return isRecord(map) ? Object.keys(map).length : 0;
    }
    case "recentTasks":
      return firstArrayLength(value);
    case "navigationIndex":
      return Object.values(value).reduce<number>((total, item) => total + (Array.isArray(item) ? item.length : isRecord(item) ? 1 : 0), 0);
    default:
      return 0;
  }
}

export function estimateBytes(value: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).length;
  } catch {
    return 0;
  }
}

export function isSecretKey(key: string): boolean {
  return /(apiKey|appKey)$/i.test(key) || /(^|_)(token|secret|password)$/i.test(key);
}

export function redactSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redactSecrets);
  if (!isRecord(value)) return value;
  const copy: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (isSecretKey(key) && typeof item === "string" && item) {
      copy[key] = CONFIG_REDACTED_SECRET;
    } else {
      copy[key] = redactSecrets(item);
    }
  }
  return copy;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function firstArrayLength(value: Record<string, unknown>): number {
  return Object.values(value).find((item) => Array.isArray(item))?.length ?? 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
