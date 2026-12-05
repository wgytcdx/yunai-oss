import { desktopRequest } from "./desktopBridge";
import { mergeDesktopSettings, mergeSettings } from "./settings";
import { MAX_USER_SKILL_COUNT, MAX_USER_SKILLS_TOTAL_BYTES, parseUserSkillSource, type StoredUserSkill } from "./userSkills";

export interface DesktopConnectionStatus {
  migrationCompletedAt?: number;
  anyMigrationCompleted: boolean;
}

export function validateDesktopStatus(value: unknown): DesktopConnectionStatus {
  const state = value as DesktopConnectionStatus & { connected?: boolean } | null;
  if (state?.connected !== true || typeof state.anyMigrationCompleted !== "boolean" ||
      (state.migrationCompletedAt !== undefined && (!Number.isFinite(state.migrationCompletedAt) || state.migrationCompletedAt <= 0))) {
    throw new Error("桌面连接应答不兼容，请检查桌面版本。");
  }
  return { migrationCompletedAt: state.migrationCompletedAt, anyMigrationCompleted: state.anyMigrationCompleted };
}

export function validateDesktopSkills(value: unknown): StoredUserSkill[] {
  if (!Array.isArray(value) || value.length > MAX_USER_SKILL_COUNT ||
      new TextEncoder().encode(JSON.stringify(value)).byteLength > MAX_USER_SKILLS_TOTAL_BYTES) {
    throw new Error("桌面技能数据无效或超出限制。");
  }
  const ids = new Set<string>();
  return value.map(item => {
    if (!item || typeof item.code !== "string" || typeof item.filename !== "string" ||
        typeof item.folderName !== "string" || !Number.isFinite(item.updatedAt)) throw new Error("桌面技能数据无效。");
    const parsed = parseUserSkillSource(item.code, item.filename, item.folderName, item.updatedAt);
    if (parsed.id !== item.id || ids.has(parsed.id)) throw new Error("桌面技能 ID 不一致或重复。");
    ids.add(parsed.id);
    return { ...parsed, ...(typeof item.instructions === "string" ? { instructions: item.instructions } : {}) };
  });
}

export async function checkDesktopConnection() {
  const state = validateDesktopStatus(await desktopRequest("ping"));
  const [settings, skills] = await Promise.all([desktopRequest("getSettings"), desktopRequest("getUserSkills")]);
  const normalized = mergeDesktopSettings(mergeSettings(), settings);
  return { ...state, skillCount: validateDesktopSkills(skills).length, serviceMode: normalized.serviceMode };
}
