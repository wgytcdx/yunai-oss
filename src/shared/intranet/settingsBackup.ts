import { redactSecrets, isSecretKey } from "../configBackup";
// 内网功能 9：设置导入导出（内网多机同步配置）
// 内网同事常需在本人多台机器间同步配置；导出/导入为 JSON，可选是否含密钥。
// 密钥（API Key）默认脱敏为占位，导入时保留本机既有值，避免明文外泄。
export interface BackupOptions {
  includeSecrets?: boolean;
}

export const REDACTED_SECRET = "__KEEP_EXISTING__";

export function exportSettingsBackup(settings: unknown, options: BackupOptions = {}): string {
  const payload = options.includeSecrets ?
    { version: 1, exportedAt: Date.now(), settings } :
    { version: 1, exportedAt: Date.now(), settings: redactSecrets(settings) };
  return JSON.stringify(payload, null, 2);
}

export interface ImportResult {
  ok: boolean;
  settings?: unknown;
  error?: string;
}

export function importSettingsBackup(raw: string, options: BackupOptions = {}): ImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "备份内容不是合法 JSON。" };
  }
  if (!isRecord(parsed) || typeof parsed.version !== "number" || !("settings" in parsed)) {
    return { ok: false, error: "备份格式无法识别。" };
  }
  const settings = parsed.settings;
  if (!isRecord(settings)) return { ok: false, error: "备份缺少设置内容。" };
  if (!options.includeSecrets) {
    stripRedactedSecrets(settings);
  }
  return { ok: true, settings };
}

function stripRedactedSecrets(settings: Record<string, unknown>): void {
  for (const [key, value] of Object.entries(settings)) {
    if (isSecretKey(key) && value === REDACTED_SECRET) {
      delete settings[key];
    } else if (isRecord(value)) {
      stripRedactedSecrets(value);
    }
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
