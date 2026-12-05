import { describe, expect, it } from "vitest";
import { desktopSharedSettings, mergeDesktopSettings, mergeSettings } from "./settings";
import { validateDesktopSkills, validateDesktopStatus } from "./desktopCooperation";
import { buildUserSkillSource, KEEP_LOGIN_SKILL_TEMPLATE, parseUserSkillSource } from "./userSkills";

describe("Windows cooperation boundaries", () => {
  it("keeps extension-only configuration locally and never transfers the DSH token", () => {
    const local = mergeSettings({ dshService: { token: "local-test-token" },
      siteActionPreferences: [{ hostname: "oa.example.com", defaultAction: "explain" }],
      onboarding: { completed: ["configure-service"], version: 1, dismissed: false } });
    const shared = desktopSharedSettings(local);
    expect(shared).not.toHaveProperty("dshService");
    expect(shared).not.toHaveProperty("siteActionPreferences");
    expect(mergeDesktopSettings(local, mergeSettings())).toMatchObject({
      dshService: local.dshService, siteActionPreferences: local.siteActionPreferences, onboarding: local.onboarding
    });
    expect(() => desktopSharedSettings(mergeSettings({ serviceMode: "dsh" }))).toThrow("不支持 DSH");
  });

  it("rejects malformed configuration instead of replacing local values with defaults", () => {
    for (const remote of [null, {}, { serviceMode: "external" }, { ...mergeSettings(), externalService: { format: "unknown" } },
      { ...mergeSettings(), internalService: { serviceUrl: "https://example.com/ai" } },
      { ...mergeSettings(), externalService: { ...mergeSettings().externalService, prompts: { ...mergeSettings().externalService.prompts, custom: 42 } } }
    ]) {
      expect(() => mergeDesktopSettings(mergeSettings(), remote)).toThrow("配置无效");
    }
  });

  it("checks the actual desktop response and reparses skills without executing them", () => {
    expect(validateDesktopStatus({ connected: true, anyMigrationCompleted: false })).toEqual({ migrationCompletedAt: undefined, anyMigrationCompleted: false });
    for (const state of [{}, { connected: false }, { connected: true, anyMigrationCompleted: true, migrationCompletedAt: NaN }]) {
      expect(() => validateDesktopStatus(state)).toThrow("不兼容");
    }
    const skill = parseUserSkillSource(buildUserSkillSource(KEEP_LOGIN_SKILL_TEMPLATE), "browser.js", "sample", 1);
    expect(validateDesktopSkills([skill])[0].requiresConfirmation).toBe(true);
    expect(() => validateDesktopSkills([skill, skill])).toThrow("重复");
    expect(() => validateDesktopSkills([{ ...skill, id: "wrong-id" }])).toThrow("不一致");
    expect(() => validateDesktopSkills([{ id: "sample" }])).toThrow("无效");
  });
});
