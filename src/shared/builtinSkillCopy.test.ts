import { describe, expect, it } from "vitest";
import { buildBuiltInSkillCopyDraft, builtInSkillDisplayName } from "./builtinSkillCopy";
import type { BuiltInSkillDefinition } from "./skills";

const skill = {
  id: "keep-login-alive",
  name: "定时刷新登录态",
  description: "周期性刷新登录态。",
  aliases: ["保持登录态"],
  naturalLanguageTriggers: ["保持登录"],
  runtime: "browser",
  entry: "skills/keep-login-alive/browser.js",
  world: "ISOLATED",
  allowedMatches: ["http://*/*", "https://*/*"],
  requiresConfirmation: true,
  schedule: { defaultIntervalMinutes: 10, minIntervalMinutes: 1, maxIntervalMinutes: 720 }
} as BuiltInSkillDefinition;

describe("内置 Skill 副本", () => {
  it("会话保持在界面显示为亲切名称", () => {
    expect(builtInSkillDisplayName(skill)).toBe("会话保持");
    expect(builtInSkillDisplayName({ id: "other", name: "其他 Skill" })).toBe("其他 Skill");
  });

  it("生成 -copy 副本并保留调度配置", () => {
    const draft = buildBuiltInSkillCopyDraft(skill);
    expect(draft.id).toBe("keep-login-alive-copy");
    expect(draft.name).toBe("会话保持（副本）");
    expect(draft.schedule?.defaultIntervalMinutes).toBe(10);
    expect(draft.aliases).toEqual(["保持登录态"]);
  });

  it("副本 id 冲突时递增编号", () => {
    const draft = buildBuiltInSkillCopyDraft(skill, ["keep-login-alive-copy", "keep-login-alive-copy-2"]);
    expect(draft.id).toBe("keep-login-alive-copy-3");
  });

  it("不修改原始 Skill 定义", () => {
    const draft = buildBuiltInSkillCopyDraft(skill);
    draft.aliases.push("新别名");
    expect(skill.aliases).toEqual(["保持登录态"]);
  });
});
