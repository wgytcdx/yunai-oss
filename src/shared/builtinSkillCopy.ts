import type { BuiltInSkillDefinition } from "./skills";

// 内置 Skill 在「用户 Skill」模块中的展示名覆盖。
// 保留注册表里的正式名称，仅在界面与副本命名时使用更口语化的名称。
export const BUILTIN_SKILL_DISPLAY_NAMES: Record<string, string> = {
  "keep-login-alive": "会话保持"
};

export function builtInSkillDisplayName(skill: Pick<BuiltInSkillDefinition, "id" | "name">): string {
  return BUILTIN_SKILL_DISPLAY_NAMES[skill.id] ?? skill.name;
}

export interface BuiltInSkillCopyDraft {
  id: string;
  name: string;
  description: string;
  aliases: string[];
  naturalLanguageTriggers: string[];
  allowedMatches: string[];
  world: "ISOLATED" | "MAIN";
  schedule?: BuiltInSkillDefinition["schedule"];
}

export function buildBuiltInSkillCopyDraft(
  skill: BuiltInSkillDefinition,
  existingIds: Iterable<string> = []
): BuiltInSkillCopyDraft {
  const taken = new Set(existingIds);
  const base = `${skill.id}-copy`;
  let id = base;
  let index = 2;
  while (taken.has(id)) {
    id = `${base}-${index}`;
    index += 1;
  }
  return {
    id,
    name: `${builtInSkillDisplayName(skill)}（副本）`,
    description: skill.description,
    aliases: [...skill.aliases],
    naturalLanguageTriggers: [...skill.naturalLanguageTriggers],
    allowedMatches: [...skill.allowedMatches],
    world: skill.world,
    schedule: skill.schedule ? { ...skill.schedule } : undefined
  };
}
