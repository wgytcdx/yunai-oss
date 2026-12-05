import { describe, expect, it } from "vitest";
import { filterSkillMentions, getSkillMentionRange, insertSkillMention } from "./skillMention";
import type { BuiltInSkillDefinition } from "./skills";

const skills: BuiltInSkillDefinition[] = [
  {
    id: "keep-login-alive",
    name: "定时刷新登录态",
    description: "保持业务系统会话",
    aliases: ["保持登录"],
    naturalLanguageTriggers: [],
    runtime: "browser",
    entry: "",
    world: "ISOLATED",
    allowedMatches: ["<all_urls>"],
    requiresConfirmation: true
  }
];

describe("skill mention menu", () => {
  it("recognizes a leading mention and rejects ordinary text mentions", () => {
    expect(getSkillMentionRange("@登录", 3)).toEqual({ start: 0, end: 3, query: "登录" });
    expect(getSkillMentionRange("请执行 @登录", 7)).toBeNull();
  });

  it("filters by name, id, alias and description", () => {
    expect(filterSkillMentions(skills, "登录")).toHaveLength(1);
    expect(filterSkillMentions(skills, "keep-login")).toHaveLength(1);
    expect(filterSkillMentions(skills, "业务系统")).toHaveLength(1);
  });

  it("inserts the selected name and keeps trailing text", () => {
    const range = getSkillMentionRange("@登录", 3)!;
    expect(insertSkillMention("@登录 每10分钟", range, "定时刷新登录态")).toEqual({
      value: "@定时刷新登录态 每10分钟",
      caret: 8
    });
  });
});
