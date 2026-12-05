import { describe, expect, it } from "vitest";
import { CONFIG_BACKUP_PREFS_KEY, CONFIG_BACKUP_STORAGE_KEY, CONFIG_REDACTED_SECRET, buildConfigSnapshot } from "./configBackup";
import {
  applyConfigSnapshot,
  collectConfigSnapshot,
  getAutoSnapshotStatus,
  readBackupPrefs,
  restoreMissingConfig,
  saveAutoSnapshot,
  writeBackupPrefs,
  type ConfigStorageAdapter
} from "./configStore";

function memoryAdapter(initial: Record<string, unknown> = {}): ConfigStorageAdapter & { values: Record<string, unknown> } {
  const values = { ...initial };
  return {
    values,
    async get(keys) {
      return Object.fromEntries(keys.filter((key) => key in values).map((key) => [key, values[key]]));
    },
    async set(next) {
      Object.assign(values, next);
    }
  };
}

const settingsValue = {
  serviceMode: "internal",
  internalService: { serviceUrl: "https://internal-ai.example.com/service_run_stream", prompts: { explain: "内网解释" } },
  externalService: { profiles: { openai: { apiKey: "sk-old", model: "gpt" } } }
};

describe("配置存储层", () => {
  it("收集配置时保留已有 key 并脱敏", async () => {
    const adapter = memoryAdapter({ yunaiSettings: settingsValue, yunaiUserSkills: [{ id: "s1" }] });
    const snapshot = await collectConfigSnapshot(adapter, { appVersion: "1.3.0" });
    expect(JSON.stringify(snapshot)).toContain(CONFIG_REDACTED_SECRET);
    expect(JSON.stringify(snapshot)).not.toContain("sk-old");
    expect(snapshot.data.userSkills?.yunaiUserSkills).toHaveLength(1);
  });

  it.each(["merge", "replace"] as const)("%s 导入脱敏配置保留现有密钥", async mode => {
    const adapter = memoryAdapter({ yunaiSettings: settingsValue });
    const snapshot = buildConfigSnapshot({
      settings: {
        yunaiSettings: {
          serviceMode: "internal",
          internalService: { serviceUrl: "http://new-host/stream", prompts: { explain: "新解释" } },
          externalService: { profiles: { openai: { apiKey: CONFIG_REDACTED_SECRET, model: "gpt-4o" } } }
        }
      }
    });
    const result = await applyConfigSnapshot(adapter, snapshot, { mode });
    const saved = adapter.values.yunaiSettings as Record<string, unknown>;
    expect((saved.externalService as { profiles: { openai: { apiKey: string } } }).profiles.openai.apiKey).toBe("sk-old");
    expect(JSON.stringify(saved)).toContain("http://new-host/stream");
    expect(result.skippedSecrets).toBe(1);
  });

  it("覆盖导入时替换对应分区", async () => {
    const adapter = memoryAdapter({ yunaiUserSkills: [{ id: "old" }] });
    const snapshot = buildConfigSnapshot({ userSkills: { yunaiUserSkills: [{ id: "new" }] } });
    await applyConfigSnapshot(adapter, snapshot, { mode: "replace" });
    expect(adapter.values.yunaiUserSkills).toEqual([{ id: "new" }]);
  });

  it("合并数组时按 id 去重更新", async () => {
    const adapter = memoryAdapter({ yunaiUserSkills: [{ id: "a", name: "旧" }, { id: "b", name: "保留" }] });
    const snapshot = buildConfigSnapshot({ userSkills: { yunaiUserSkills: [{ id: "a", name: "新" }, { id: "c", name: "新增" }] } });
    await applyConfigSnapshot(adapter, snapshot, { mode: "merge" });
    const list = adapter.values.yunaiUserSkills as Array<{ id: string; name: string }>;
    expect(list).toHaveLength(3);
    expect(list.find((item) => item.id === "a")?.name).toBe("新");
    expect(list.find((item) => item.id === "b")?.name).toBe("保留");
  });

  it("自动快照可在配置缺失时恢复，配置完整时不覆盖", async () => {
    const adapter = memoryAdapter({ yunaiSettings: settingsValue, yunaiUserSkills: [{ id: "s1" }] });
    await saveAutoSnapshot(adapter, { appVersion: "1.3.0" });
    expect(adapter.values[CONFIG_BACKUP_STORAGE_KEY]).toBeTruthy();

    const empty = memoryAdapter();
    Object.assign(empty.values, adapter.values);
    delete empty.values.yunaiSettings;
    const restored = await restoreMissingConfig(empty);
    expect(restored.restored).toBe(true);
    expect(empty.values.yunaiSettings).toMatchObject({ internalService: settingsValue.internalService });
    expect(JSON.stringify(empty.values)).not.toContain("sk-old");

    const intact = memoryAdapter({ yunaiSettings: settingsValue, yunaiUserSkills: [{ id: "s1" }] });
    Object.assign(intact.values, adapter.values);
    const noop = await restoreMissingConfig(intact);
    expect(noop.restored).toBe(false);
  });

  it("备份偏好可读写，状态包含体积与分区数", async () => {
    const adapter = memoryAdapter({ yunaiSettings: settingsValue });
    expect((await readBackupPrefs(adapter)).autoBackup).toBe(true);
    const prefs = await writeBackupPrefs(adapter, { autoBackup: false });
    expect(prefs.autoBackup).toBe(false);
    expect(adapter.values[CONFIG_BACKUP_PREFS_KEY]).toBeTruthy();
    await saveAutoSnapshot(adapter);
    const status = await getAutoSnapshotStatus(adapter);
    expect(status.exists).toBe(true);
    expect(status.bytes).toBeGreaterThan(0);
    expect(status.autoBackup).toBe(false);
  });
});
