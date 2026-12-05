import { describe, expect, it } from "vitest";
import { isSkillUrlAllowed, listBuiltInSkills, resolveBuiltInSkillCommand } from "./skills";

describe("project built-in skills", () => {
  it("registers the original three and ten new intranet Skills", () => {
    expect(listBuiltInSkills().map((skill) => skill.id)).toEqual([
      "batch-create-branches",
      "copy-selection-markdown",
      "copy-visible-text",
      "css-class-inventory",
      "date-normalize",
      "expand-all-collapsed",
      "export-annotated-html",
      "export-page-markdown",
      "export-table-csv",
      "form-field-inventory",
      "heading-anchor-map",
      "highlight-keyword",
      "image-alt-audit",
      "inline-style-audit",
      "json-format-highlight",
      "keep-login-alive",
      "lazy-load-images",
      "link-health-probe",
      "ocr-image-alt",
      "page-change-watch",
      "page-outline",
      "page-reading-progress",
      "page-word-counter",
      "password-strength-guide",
      "pomodoro-reminder",
      "print-friendly-view",
      "qr-decode-selection",
      "restore-form-draft",
      "same-origin-links",
      "save-form-draft",
      "slugify-export-title",
      "table-filter",
      "table-statistics"
    ]);
  });

  it("resolves every new Skill by mention and its natural language trigger", () => {
    const newSkills = listBuiltInSkills().filter((skill) => !["batch-create-branches", "keep-login-alive", "pomodoro-reminder"].includes(skill.id));
    expect(newSkills).toHaveLength(30);
    for (const skill of newSkills) {
      expect(resolveBuiltInSkillCommand(`@${skill.name}`)?.skill.id).toBe(skill.id);
      expect(resolveBuiltInSkillCommand(skill.naturalLanguageTriggers[0])?.skill.id).toBe(skill.id);
      expect(isSkillUrlAllowed(skill, "https://intranet.example.test/work")).toBe(true);
    }
    expect(newSkills.filter((skill) => skill.requiresConfirmation).map((skill) => skill.id)).toEqual([
      "date-normalize",
      "expand-all-collapsed",
      "export-annotated-html",
      "json-format-highlight",
      "lazy-load-images",
      "page-change-watch",
      "password-strength-guide",
      "print-friendly-view",
      "restore-form-draft",
      "save-form-draft"
    ]);
  });

  it("resolves an explicit skill command and seconds to minutes", () => {
    const command = resolveBuiltInSkillCommand("@定时刷新登录态 每600秒执行一次");
    expect(command).toMatchObject({
      explicit: true,
      operation: "start",
      intervalMinutes: 10,
      skill: { id: "keep-login-alive" }
    });
  });

  it("resolves a Skill mention on the first turn without conversation state", () => {
    expect(resolveBuiltInSkillCommand("@定时刷新登录态 开始执行")).toMatchObject({
      explicit: true,
      operation: "start",
      skill: { id: "keep-login-alive" }
    });
  });

  it("resolves natural language stop and status operations", () => {
    expect(resolveBuiltInSkillCommand("停止定时刷新登录态")?.operation).toBe("stop");
    expect(resolveBuiltInSkillCommand("查看定时刷新登录态状态")?.operation).toBe("status");
  });

  it("uses the default interval and clamps too-short intervals", () => {
    expect(resolveBuiltInSkillCommand("帮我保持当前系统登录")?.intervalMinutes).toBe(10);
    expect(resolveBuiltInSkillCommand("@保持登录态 每10秒一次")?.intervalMinutes).toBe(1);
  });

  it("allows ordinary HTTP pages and rejects browser-internal pages", () => {
    const skill = resolveBuiltInSkillCommand("@定时刷新登录态")?.skill;
    expect(skill).toBeDefined();
    expect(isSkillUrlAllowed(skill!, "https://example.com/app/home?x=1")).toBe(true);
    expect(isSkillUrlAllowed(skill!, "chrome://extensions")).toBe(false);
  });

  it("does not hijack conversational questions containing skill trigger words", () => {
    expect(resolveBuiltInSkillCommand("为什么内网系统无法保持登录态？请帮我分析原因")).toBeNull();
    expect(resolveBuiltInSkillCommand("请问生成页面大纲的原理是什么？")).toBeNull();
    expect(resolveBuiltInSkillCommand("帮我生成页面大纲")?.skill.id).toBe("page-outline");
  });
});
