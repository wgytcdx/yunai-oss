import type { BuiltInSkillDefinition } from "./skills";

export interface SkillMentionRange {
  start: number;
  end: number;
  query: string;
}

export function getSkillMentionRange(value: string, caret: number): SkillMentionRange | null {
  const beforeCaret = value.slice(0, Math.max(0, caret));
  const match = beforeCaret.match(/^\s*@([^\s@，,。；;：:]*)$/u);
  if (!match) return null;
  const start = beforeCaret.lastIndexOf("@");
  return { start, end: beforeCaret.length, query: match[1] ?? "" };
}

export function filterSkillMentions<T extends BuiltInSkillDefinition>(
  skills: T[],
  query: string,
  limit = 8
): T[] {
  const normalized = query.trim().toLocaleLowerCase();
  const unique = Array.from(new Map(skills.map((skill) => [skill.id, skill])).values());
  if (!normalized) return unique.slice(0, limit);
  return unique
    .filter((skill) =>
      [skill.name, skill.id, skill.description, ...skill.aliases]
        .some((value) => value.toLocaleLowerCase().includes(normalized))
    )
    .slice(0, limit);
}

export function insertSkillMention(
  value: string,
  range: SkillMentionRange,
  skillName: string
): { value: string; caret: number } {
  const suffix = value.slice(range.end);
  const inserted = `@${skillName}${/^\s/u.test(suffix) ? "" : " "}`;
  const nextValue = `${value.slice(0, range.start)}${inserted}${suffix}`;
  return { value: nextValue, caret: range.start + inserted.length };
}
