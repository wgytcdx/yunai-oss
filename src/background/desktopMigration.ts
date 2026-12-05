import { nativeDesktopRequest, DESKTOP_PAIR_KEY } from "../shared/desktopBridge";
import { getConversation, searchConversations } from "../shared/conversationHistory";
import { desktopSharedSettings, mergeDesktopSettings, mergeSettings, YUNAI_SETTINGS_KEY } from "../shared/settings";
import { YUNAI_USER_SKILLS_KEY } from "../shared/userSkills";
import { validateDesktopSkills, validateDesktopStatus } from "../shared/desktopCooperation";

let migrating = false;

export async function migrateDesktopData(): Promise<{ conversations: number; skills: number; alreadyMigrated: boolean }> {
  if (migrating) throw new Error("桌面迁移正在进行，请等待完成。");
  migrating = true;
  try { return await migrate(); } finally { migrating = false; }
}

async function migrate(): Promise<{ conversations: number; skills: number; alreadyMigrated: boolean }> {
  const stored = await chrome.storage.local.get([YUNAI_SETTINGS_KEY, YUNAI_USER_SKILLS_KEY]);
  const local = mergeSettings(stored[YUNAI_SETTINGS_KEY]);
  const shared = desktopSharedSettings(local);
  const state = validateDesktopStatus(await nativeDesktopRequest("ping"));
  // Validate the destination before any migration writes.
  mergeDesktopSettings(local, await nativeDesktopRequest("getSettings"));
  const desktopSkills = validateDesktopSkills(await nativeDesktopRequest("getUserSkills"));
  const skills = validateDesktopSkills(stored[YUNAI_USER_SKILLS_KEY] ?? []);
  const mergedSkills = [...desktopSkills, ...skills.filter((skill) => !desktopSkills.some((existing) => existing.id === skill.id))];
  validateDesktopSkills(mergedSkills);
  if (stored[YUNAI_SETTINGS_KEY] && !state.anyMigrationCompleted) {
    await nativeDesktopRequest("saveSettings", shared);
    const readback = mergeDesktopSettings(local, await nativeDesktopRequest("getSettings"));
    if (!sameValue(readback.internalService, local.internalService) ||
        !sameValue(readback.externalService, local.externalService) || readback.serviceMode !== local.serviceMode) {
      throw new Error("桌面服务配置读回不一致，未完成配对。");
    }
  }
  await nativeDesktopRequest("saveUserSkills", { skills: mergedSkills });
  const savedSkills = validateDesktopSkills(await nativeDesktopRequest("getUserSkills"));
  if (savedSkills.length !== mergedSkills.length || mergedSkills.some(skill => !sameValue(skill, savedSkills.find(item => item.id === skill.id)))) {
    throw new Error("用户 Skill 迁移读回不一致，未完成配对。");
  }
  let conversations = 0;
  for (const archivedOnly of [false, true]) {
    let offset = 0;
    while (true) {
      const page = await searchConversations({ archivedOnly, offset, limit: 50 });
      const records = (await Promise.all(page.items.map((item) => getConversation(item.id))))
        .filter((record): record is NonNullable<typeof record> => Boolean(record));
      if (records.length !== page.items.length) throw new Error("本地对话读取不完整，请重试迁移。");
      for (let start = 0; start < records.length;) {
        const batch: typeof records = [];
        let bytes = 0;
        while (start < records.length && batch.length < 10) {
          const record = records[start];
          const size = new TextEncoder().encode(JSON.stringify(record)).length;
          if (size > 15 * 1024 * 1024) throw new Error(`对话 ${record.id} 超过单条迁移大小限制。`);
          if (batch.length && bytes + size > 1024 * 1024) break;
          batch.push(record);
          bytes += size;
          start++;
        }
        const result = await nativeDesktopRequest<{ imported: number; skipped: number }>("importConversations", { records: batch });
        if (result.imported + result.skipped !== batch.length) throw new Error("对话迁移数量不一致。");
        for (const record of batch) {
          const readback = await nativeDesktopRequest<typeof record | null>("getConversation", { id: record.id });
          if (!readback || readback.id !== record.id || !Array.isArray(readback.messages) ||
              !Number.isInteger(readback.revision) || readback.revision < record.revision ||
              (readback.revision === record.revision && !sameValue(record, readback))) {
            throw new Error("对话迁移读回不一致，未完成配对。");
          }
        }
        conversations += batch.length;
      }
      if (!page.hasMore) break;
      if (!page.items.length) throw new Error("对话分页数据无效。");
      offset += page.items.length;
    }
  }
  await nativeDesktopRequest("markMigrationComplete");
  await syncDesktopSettingsMirror();
  return { conversations, skills: skills.length, alreadyMigrated: Boolean(state.migrationCompletedAt) };
}

async function syncDesktopSettingsMirror(): Promise<void> {
  const stored = await chrome.storage.local.get(YUNAI_SETTINGS_KEY);
  const settings = mergeDesktopSettings(mergeSettings(stored[YUNAI_SETTINGS_KEY]), await nativeDesktopRequest("getSettings"));
  const profiles = settings.externalService.profiles;
  await chrome.storage.local.set({
    [DESKTOP_PAIR_KEY]: true,
    [YUNAI_SETTINGS_KEY]: { ...settings, externalService: { ...settings.externalService, profiles: {
      openai: { ...profiles.openai, apiKey: "" }, anthropic: { ...profiles.anthropic, apiKey: "" }, gemini: { ...profiles.gemini, apiKey: "" }
    } } }
  });
}

function sameValue(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object" || Array.isArray(left) !== Array.isArray(right)) return false;
  const a = Object.entries(left).filter(([, value]) => value !== undefined);
  const b = Object.entries(right).filter(([, value]) => value !== undefined);
  return a.length === b.length && a.every(([key, value]) => Object.hasOwn(right, key) && sameValue(value, (right as Record<string, unknown>)[key]));
}

