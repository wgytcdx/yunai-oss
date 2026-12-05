// 配置持久化的存储层：收集、应用、自动快照与缺失恢复。
import {
  CONFIG_BACKUP_PREFS_KEY,
  CONFIG_BACKUP_STORAGE_KEY,
  CONFIG_REDACTED_SECRET,
  CONFIG_SECTIONS,
  buildConfigSnapshot,
  estimateBytes,
  redactSecrets,
  validateConfigSnapshot,
  type ConfigSectionId,
  type ConfigSnapshot
} from "./configBackup";
import type { ConversationRecord } from "./conversationHistory";
import { mergeSettings, YUNAI_SETTINGS_KEY } from "./settings";
import {
  extractSecretsFromSettings,
  isTrustedExtensionRuntime,
  mergeSecretsIntoSettings,
  readServiceSecrets,
  stripSecretsFromSettings,
  writeServiceSecrets
} from "./secretStore";

export interface ConfigStorageAdapter {
  get(keys: string[]): Promise<Record<string, unknown>>;
  set(values: Record<string, unknown>): Promise<void>;
}

export interface BackupPrefs {
  autoBackup: boolean;
  updatedAt: number;
}

export const DEFAULT_BACKUP_PREFS: BackupPrefs = { autoBackup: true, updatedAt: 0 };

export function createChromeConfigAdapter(): ConfigStorageAdapter {
  if (typeof chrome === "undefined" || !chrome.storage?.local) {
    throw new Error("当前环境不支持扩展本地存储。");
  }
  return {
    get: async (keys) => {
      const stored = await chrome.storage.local.get(keys);
      if (keys.includes(YUNAI_SETTINGS_KEY) && stored[YUNAI_SETTINGS_KEY] && isTrustedExtensionRuntime()) {
        const secrets = await readServiceSecrets();
        stored[YUNAI_SETTINGS_KEY] = mergeSecretsIntoSettings(
          mergeSettings(stored[YUNAI_SETTINGS_KEY] as Parameters<typeof mergeSettings>[0]),
          secrets
        );
      }
      return stored;
    },
    set: async (values) => {
      const next = { ...values };
      if (YUNAI_SETTINGS_KEY in next && next[YUNAI_SETTINGS_KEY] && isTrustedExtensionRuntime()) {
        const merged = mergeSettings(next[YUNAI_SETTINGS_KEY] as Parameters<typeof mergeSettings>[0]);
        if (!await writeServiceSecrets(extractSecretsFromSettings(merged))) {
          throw new Error("凭据保险箱暂不可用，未保存配置，请重试。");
        }
        next[YUNAI_SETTINGS_KEY] = stripSecretsFromSettings(merged);
      }
      await chrome.storage.local.set(next);
    }
  };
}

export const LIGHT_SECTIONS: ConfigSectionId[] = [
  "settings",
  "userSkills",
  "siteHelp",
  "pageTools",
  "fieldMappings",
  "recentTasks",
  "skillTasks"
];

export async function collectConfigSnapshot(
  adapter: ConfigStorageAdapter,
  options: {
    includeSecrets?: boolean;
    conversations?: ConversationRecord[];
    appVersion?: string;
    extensionId?: string;
    autoSnapshot?: boolean;
    sections?: ConfigSectionId[];
  } = {}
): Promise<ConfigSnapshot> {
  const selected = options.sections?.length ? CONFIG_SECTIONS.filter((section) => options.sections!.includes(section.id)) : CONFIG_SECTIONS;
  const keys = selected.flatMap((section) => section.storageKeys);
  const stored = await adapter.get(keys);
  const data: Partial<Record<ConfigSectionId, Record<string, unknown>>> = {};
  for (const section of selected) {
    const sectionData: Record<string, unknown> = {};
    for (const key of section.storageKeys) {
      if (stored[key] !== undefined) sectionData[key] = stored[key];
    }
    if (Object.keys(sectionData).length) data[section.id] = sectionData;
  }
  return buildConfigSnapshot(data, {
    includeSecrets: options.includeSecrets,
    conversations: options.conversations,
    appVersion: options.appVersion,
    extensionId: options.extensionId,
    autoSnapshot: options.autoSnapshot
  });
}

export interface ApplyResult {
  appliedSections: ConfigSectionId[];
  writtenKeys: string[];
  skippedSecrets: number;
}

export async function applyConfigSnapshot(
  adapter: ConfigStorageAdapter,
  snapshot: ConfigSnapshot,
  options: { mode?: "merge" | "replace" } = {}
): Promise<ApplyResult> {
  const validation = validateConfigSnapshot(snapshot);
  if (!validation.ok) throw new Error(validation.error);
  const mode = options.mode ?? "merge";
  const keys = CONFIG_SECTIONS.flatMap((section) => section.storageKeys);
  const current = await adapter.get(keys);
  const writes: Record<string, unknown> = {};
  const appliedSections: ConfigSectionId[] = [];
  let skippedSecrets = 0;

  for (const section of CONFIG_SECTIONS) {
    const sectionData = snapshot.data[section.id];
    if (!sectionData) continue;
    let touched = false;
    for (const key of section.storageKeys) {
      if (!(key in sectionData)) continue;
      const incoming = sectionData[key];
      const existing = current[key];
      const result = mergeConfigValue(existing, incoming, mode);
      skippedSecrets += result.skippedSecrets;
      if (!result.skip) {
        if (key === "yunaiBuiltInSkillTasks" && Array.isArray(result.value)) {
          writes[key] = result.value.map((task) =>
            task && typeof task === "object" && !Array.isArray(task) ? { ...task, enabled: false } : task
          );
        } else if (key === "yunaiUserSkills" && Array.isArray(result.value)) {
          writes[key] = result.value.map((skill) =>
            skill && typeof skill === "object" && !Array.isArray(skill) && "code" in skill
              ? { ...skill, requiresConfirmation: true }
              : skill
          );
        } else {
          writes[key] = result.value;
        }
        touched = true;
      }
    }
    if (touched) appliedSections.push(section.id);
  }

  if (Object.keys(writes).length) await adapter.set(writes);
  return { appliedSections, writtenKeys: Object.keys(writes), skippedSecrets };
}

export async function readAutoSnapshot(adapter: ConfigStorageAdapter): Promise<ConfigSnapshot | null> {
  const stored = await adapter.get([CONFIG_BACKUP_STORAGE_KEY]);
  const value = stored[CONFIG_BACKUP_STORAGE_KEY];
  if (!validateConfigSnapshot(value).ok) return null;
  const snapshot = value as ConfigSnapshot;
  if (!snapshot.includeSecrets) return snapshot;
  const clean = { ...snapshot, includeSecrets: false, data: redactSecrets(snapshot.data) as ConfigSnapshot["data"] };
  await adapter.set({ [CONFIG_BACKUP_STORAGE_KEY]: clean });
  return clean;
}

export async function saveAutoSnapshot(
  adapter: ConfigStorageAdapter,
  options: { appVersion?: string; extensionId?: string } = {}
): Promise<ConfigSnapshot> {
  const snapshot = await collectConfigSnapshot(adapter, {
    includeSecrets: false,
    appVersion: options.appVersion,
    extensionId: options.extensionId,
    autoSnapshot: true,
    sections: LIGHT_SECTIONS
  });
  await adapter.set({ [CONFIG_BACKUP_STORAGE_KEY]: snapshot });
  return snapshot;
}

export interface RestoreResult {
  restored: boolean;
  appliedSections: ConfigSectionId[];
  reason: string;
}

/**
 * 升级/启动时调用：只恢复“当前完全缺失”的分区，不覆盖用户已有配置。
 * 这样既能在初次安装或配置被清空时自动恢复，也不会把用户后来的修改回滚。
 */
export async function restoreMissingConfig(adapter: ConfigStorageAdapter): Promise<RestoreResult> {
  const snapshot = await readAutoSnapshot(adapter);
  if (!snapshot) return { restored: false, appliedSections: [], reason: "没有可用的本机快照。" };

  const keys = CONFIG_SECTIONS.flatMap((section) => section.storageKeys);
  const current = await adapter.get(keys);
  const missing: Partial<Record<ConfigSectionId, Record<string, unknown>>> = {};
  let hasAnySettings = current.yunaiSettings !== undefined;

  for (const section of CONFIG_SECTIONS) {
    const sectionData = snapshot.data[section.id];
    if (!sectionData) continue;
    const allMissing = section.storageKeys.every((key) => current[key] === undefined);
    if (!allMissing) continue;
    missing[section.id] = sectionData;
  }

  if (!Object.keys(missing).length) {
    return { restored: false, appliedSections: [], reason: "当前配置完整，无需恢复。" };
  }

  // 首次安装/配置被清空时，settings 缺失则整包恢复；否则只补缺失分区。
  const result = await applyConfigSnapshot(adapter, { ...snapshot, data: missing }, { mode: "replace" });
  return {
    restored: result.appliedSections.length > 0,
    appliedSections: result.appliedSections,
    reason: hasAnySettings ? "已补齐缺失的配置分区。" : "检测到配置为空，已从本机快照恢复。"
  };
}

export async function readBackupPrefs(adapter: ConfigStorageAdapter): Promise<BackupPrefs> {
  const stored = await adapter.get([CONFIG_BACKUP_PREFS_KEY]);
  const value = stored[CONFIG_BACKUP_PREFS_KEY];
  if (!value || typeof value !== "object") return { ...DEFAULT_BACKUP_PREFS };
  const record = value as Record<string, unknown>;
  return {
    autoBackup: record.autoBackup !== false,
    updatedAt: typeof record.updatedAt === "number" ? record.updatedAt : 0
  };
}

export async function writeBackupPrefs(adapter: ConfigStorageAdapter, prefs: Partial<BackupPrefs>): Promise<BackupPrefs> {
  const current = await readBackupPrefs(adapter);
  const next: BackupPrefs = {
    autoBackup: prefs.autoBackup ?? current.autoBackup,
    updatedAt: Date.now()
  };
  await adapter.set({ [CONFIG_BACKUP_PREFS_KEY]: next });
  return next;
}

export interface AutoSnapshotStatus {
  exists: boolean;
  createdAt?: number;
  bytes?: number;
  sections: number;
  autoBackup: boolean;
  updatedAt: number;
}

export async function getAutoSnapshotStatus(adapter: ConfigStorageAdapter): Promise<AutoSnapshotStatus> {
  const [snapshot, prefs] = await Promise.all([readAutoSnapshot(adapter), readBackupPrefs(adapter)]);
  return {
    exists: Boolean(snapshot),
    createdAt: snapshot?.createdAt,
    bytes: snapshot ? estimateBytes(snapshot) : undefined,
    sections: snapshot ? Object.keys(snapshot.data).length : 0,
    autoBackup: prefs.autoBackup,
    updatedAt: snapshot?.createdAt ?? prefs.updatedAt
  };
}

function mergeConfigValue(
  existing: unknown,
  incoming: unknown,
  mode: "merge" | "replace"
): { value?: unknown; skip: boolean; skippedSecrets: number } {
  if (incoming === CONFIG_REDACTED_SECRET) {
    return { skip: true, skippedSecrets: 1 };
  }
  if (Array.isArray(incoming)) {
    const previous = Array.isArray(existing) ? existing : [];
    const byId = shouldMergeById(incoming);
    const oldById = new Map(previous.filter(isRecord).map(item => [item.id, item]));
    let skippedSecrets = 0;
    const incomingValues = incoming.map((item, index) => {
      const old = byId && isRecord(item) ? oldById.get(item.id) : previous[index];
      const result = mergeConfigValue(old, item, "replace");
      skippedSecrets += result.skippedSecrets;
      return result.skip ? old : result.value;
    });
    return { value: mode === "merge" && byId ? mergeArraysById(previous, incomingValues) : incomingValues, skip: false, skippedSecrets };
  }
  if (!isRecord(incoming)) {
    return { value: incoming, skip: false, skippedSecrets: 0 };
  }
  const previous = isRecord(existing) ? existing : {};
  const merged: Record<string, unknown> = mode === "replace" ? {} : { ...previous };
  let skippedSecrets = 0;
  for (const [key, value] of Object.entries(incoming)) {
    if (["__proto__", "constructor", "prototype"].includes(key)) continue;
    const child = mergeConfigValue(previous[key], value, mode);
    skippedSecrets += child.skippedSecrets;
    if (!child.skip) merged[key] = child.value;
    else if (Object.hasOwn(previous, key)) merged[key] = previous[key];
  }
  return { value: merged, skip: false, skippedSecrets };
}

function shouldMergeById(items: unknown[]): boolean {
  return items.every((item) => isRecord(item) && typeof item.id === "string");
}

function mergeArraysById(current: unknown[], incoming: unknown[]): unknown[] {
  const byId = new Map<string, unknown>();
  for (const item of current) {
    if (isRecord(item) && typeof item.id === "string") byId.set(item.id, item);
  }
  for (const item of incoming) {
    if (isRecord(item) && typeof item.id === "string") byId.set(item.id, item);
    else return incoming;
  }
  return [...byId.values()];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
