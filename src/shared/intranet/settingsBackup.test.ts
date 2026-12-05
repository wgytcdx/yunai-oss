import { describe, expect, it } from "vitest";
import { REDACTED_SECRET, exportSettingsBackup, importSettingsBackup } from "./settingsBackup";

const settings = {
  serviceMode: "internal",
  internalService: { serviceUrl: "https://internal-ai.example.com/service_run_stream", prompts: { explain: "内网解释" } },
  externalService: { profiles: { openai: { apiKey: "sk-secret", model: "gpt" } } }
};

describe("内网设置导入导出", () => {
  it("默认导出会脱敏 API Key", () => {
    const backup = exportSettingsBackup(settings);
    expect(backup).toContain(REDACTED_SECRET);
    expect(backup).not.toContain("sk-secret");
  });

  it("选择包含密钥时原样导出", () => {
    const backup = exportSettingsBackup(settings, { includeSecrets: true });
    expect(backup).toContain("sk-secret");
  });

  it("导入时剔除脱敏占位符以保留本机密钥", () => {
    const backup = exportSettingsBackup(settings);
    const result = importSettingsBackup(backup);
    expect(result.ok).toBe(true);
    const text = JSON.stringify(result.settings);
    expect(text).not.toContain(REDACTED_SECRET);
    expect(text).toContain("service_run_stream");
  });

  it("拒绝非法 JSON 与错误结构", () => {
    expect(importSettingsBackup("not json").ok).toBe(false);
    expect(importSettingsBackup('{"foo":1}').ok).toBe(false);
  });
});
