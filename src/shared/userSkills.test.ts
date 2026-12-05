import { describe, expect, it } from "vitest";
import {
  BATCH_BRANCH_SKILL_TEMPLATE,
  KEEP_LOGIN_SKILL_TEMPLATE,
  POMODORO_REMINDER_SKILL_TEMPLATE,
  buildUserSkillSource,
  parseUserSkillSource,
  stripUserSkillHeader
} from "./userSkills";

const VALID_SOURCE = `/* @yunai-skill
{
  "id": "demo-skill",
  "name": "示例技能",
  "description": "用于测试",
  "aliases": ["示例"],
  "naturalLanguageTriggers": ["执行示例技能"],
  "runtime": "browser",
  "world": "ISOLATED",
  "allowedMatches": ["https://*.example.com/*"],
  "requiresConfirmation": false,
  "schedule": {
    "defaultIntervalMinutes": 10,
    "minIntervalMinutes": 1,
    "maxIntervalMinutes": 60
  }
}
*/
(async () => ({ ok: true, message: "ok" }))();`;

describe("user skills", () => {
  it("parses a single-file browser skill and forces confirmation", () => {
    const skill = parseUserSkillSource(VALID_SOURCE, "demo.js", "my-skills", 123);
    expect(skill).toMatchObject({
      id: "demo-skill",
      source: "user",
      filename: "demo.js",
      folderName: "my-skills",
      updatedAt: 123,
      requiresConfirmation: true,
      schedule: { defaultIntervalMinutes: 10 }
    });
  });

  it("builds the visual editor template into a valid stored skill", () => {
    const source = buildUserSkillSource(KEEP_LOGIN_SKILL_TEMPLATE);
    const skill = parseUserSkillSource(source, "browser.js", "在线编辑器", 123);
    expect(skill.id).toBe("keep-login-alive-copy");
    expect(skill.schedule?.defaultIntervalMinutes).toBe(10);
    expect(stripUserSkillHeader(source)).toContain("fetch(url.href");
  });

  it.each([
    [POMODORO_REMINDER_SKILL_TEMPLATE, "attachShadow"],
    [BATCH_BRANCH_SKILL_TEMPLATE, "for (const plan of plans)"]
  ])("builds each daily-use template into a valid stored skill", (template, codeMarker) => {
    const source = buildUserSkillSource(template);
    const skill = parseUserSkillSource(source, "browser.js", "在线编辑器", 123);
    expect(skill.id).toBe(template.id);
    expect(stripUserSkillHeader(source)).toContain(codeMarker);
  });

  it("uses a non-blocking top notice for the Pomodoro template", () => {
    expect(POMODORO_REMINDER_SKILL_TEMPLATE.browserCode).toContain("data-yunai-pomodoro-notice");
    expect(POMODORO_REMINDER_SKILL_TEMPLATE.browserCode).toContain('role="status"');
    expect(POMODORO_REMINDER_SKILL_TEMPLATE.browserCode).not.toContain("window.alert");
  });

  it("rejects a script without metadata", () => {
    expect(() => parseUserSkillSource("alert('x')", "bad.js", "skills")).toThrow("缺少文件头");
  });

  it("rejects unsupported runtimes and empty match scopes", () => {
    expect(() => parseUserSkillSource(VALID_SOURCE.replace('"browser"', '"shell"'), "bad.js", "skills"))
      .toThrow("runtime=browser");
    expect(() => parseUserSkillSource(VALID_SOURCE.replace('["https://*.example.com/*"]', "[]"), "bad.js", "skills"))
      .toThrow("至少需要一个 allowedMatches");
  });

  it("rejects inverted schedule bounds", () => {
    const source = VALID_SOURCE.replace(/"minIntervalMinutes": 1,\s*"maxIntervalMinutes": 60/u, '"minIntervalMinutes": 60,\n   "maxIntervalMinutes": 1');
    expect(() => parseUserSkillSource(source, "bad.js", "skills")).toThrow("调度区间顺序无效");
  });
});
