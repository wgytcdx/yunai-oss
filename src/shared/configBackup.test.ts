import { describe, expect, it } from "vitest";
import {
  CONFIG_REDACTED_SECRET,
  CONFIG_SECTIONS,
  buildConfigSnapshot,
  countSectionValue,
  estimateBytes,
  redactSecrets,
  summarizeConfigSnapshot,
  validateConfigSnapshot
} from "./configBackup";

const settings = {
  yunaiSettings: {
    serviceMode: "internal",
    internalService: { serviceUrl: "https://internal-ai.example.com/service_run_stream", prompts: { explain: "解释", summarize: "总结" } },
    externalService: { profiles: { openai: { apiKey: "sk-secret", model: "gpt" } } }
  }
};

describe("配置快照模型", () => {
  it("默认脱敏 API 密钥", () => {
    const snapshot = buildConfigSnapshot({ settings }, { appVersion: "1.3.0" });
    const text = JSON.stringify(snapshot);
    expect(text).toContain(CONFIG_REDACTED_SECRET);
    expect(text).not.toContain("sk-secret");
    expect(snapshot.includeSecrets).toBe(false);
  });

  it("可选择包含密钥", () => {
    const snapshot = buildConfigSnapshot({ settings }, { includeSecrets: true });
    expect(JSON.stringify(snapshot)).toContain("sk-secret");
  });

  it("校验合法与非法快照", () => {
    const snapshot = buildConfigSnapshot({ settings });
    expect(validateConfigSnapshot(snapshot).ok).toBe(true);
    expect(validateConfigSnapshot(null).ok).toBe(false);
    expect(validateConfigSnapshot({ schema: "other" }).ok).toBe(false);
    expect(validateConfigSnapshot({ schema: "yunai-config-backup", version: 99, data: {} }).ok).toBe(false);
    expect(validateConfigSnapshot({ schema: "yunai-config-backup", version: 1, data: { unknown: {} } }).ok).toBe(false);
    expect(validateConfigSnapshot({ schema: "yunai-config-backup", version: 1, data: { settings: "damaged" } }).ok).toBe(false);
  });

  it("汇总各分区数量与体积", () => {
    const snapshot = buildConfigSnapshot({
      settings,
      userSkills: { yunaiUserSkills: [{ id: "a" }, { id: "b" }] },
      pageTools: { yunaiPageToolsV1: { monitors: [{ id: "m" }], notices: [{ id: "n" }, { id: "n2" }] } }
    });
    const summary = summarizeConfigSnapshot(snapshot);
    expect(summary.sections.find((section) => section.id === "userSkills")?.count).toBe(2);
    expect(summary.sections.find((section) => section.id === "pageTools")?.count).toBe(3);
    expect(summary.sections.find((section) => section.id === "settings")?.count).toBe(2);
    expect(summary.totalBytes).toBeGreaterThan(0);
  });

  it("按分区计数", () => {
    expect(countSectionValue("userSkills", { yunaiUserSkills: [{ id: "a" }] })).toBe(1);
    expect(estimateBytes({ a: 1 })).toBeGreaterThan(0);
  });

  it("分区定义覆盖全部配置 key 且唯一", () => {
    const keys = CONFIG_SECTIONS.flatMap((section) => section.storageKeys);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain("yunaiSettings");
    expect(keys).toContain("yunaiUserSkills");
    expect(keys).toContain("yunaiSiteHelpV1");
    expect(keys).toContain("yunaiPageToolsV1");
  });

  it("redactSecrets 保留非敏感值", () => {
    const redacted = redactSecrets({ apiKey: "x", model: "gpt", nested: { token: "t", name: "n" } }) as Record<string, unknown>;
    expect(redacted.apiKey).toBe(CONFIG_REDACTED_SECRET);
    expect(redacted.model).toBe("gpt");
    expect((redacted.nested as Record<string, unknown>).token).toBe(CONFIG_REDACTED_SECRET);
  });
});
