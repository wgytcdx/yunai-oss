import { BUILT_IN_SKILLS } from "../generated/skillRegistry";

export type SkillRuntime = "browser" | "prompt" | "shell";
export type SkillExecutionWorld = "ISOLATED" | "MAIN";
export type SkillOperation = "run" | "start" | "stop" | "status";

export interface BuiltInSkillSchedule {
  defaultIntervalMinutes: number;
  minIntervalMinutes: number;
  maxIntervalMinutes: number;
}

export interface BuiltInSkillDefinition {
  id: string;
  name: string;
  description: string;
  aliases: string[];
  naturalLanguageTriggers: string[];
  runtime: SkillRuntime;
  entry: string;
  world: SkillExecutionWorld;
  allowedMatches: string[];
  requiresConfirmation: boolean;
  schedule?: BuiltInSkillSchedule;
  /** 目录型 Skill 的 SKILL.md 内容；由构建脚本写入。 */
  instructions?: string;
}

export interface ResolvedSkillCommand {
  skill: BuiltInSkillDefinition;
  operation: SkillOperation;
  intervalMinutes?: number;
  explicit: boolean;
}

export interface SkillExecutionRequest {
  skillId: string;
  operation: SkillOperation;
  intervalMinutes?: number;
}

export interface SkillExecutionResponse {
  ok: boolean;
  message: string;
  skillId: string;
  operation: SkillOperation;
  nextRunAt?: number;
  lastRunAt?: number;
  error?: string;
}

const EXPLICIT_SKILL_PATTERN = /^\s*@([^\s，,。；;：:]+)/u;

export function listBuiltInSkills(): BuiltInSkillDefinition[] {
  return BUILT_IN_SKILLS;
}

export function findBuiltInSkill(skillId: string): BuiltInSkillDefinition | undefined {
  return BUILT_IN_SKILLS.find((skill) => skill.id === skillId);
}

export function resolveBuiltInSkillCommand(
  input: string,
  candidates: BuiltInSkillDefinition[] = BUILT_IN_SKILLS
): ResolvedSkillCommand | null {
  const text = input.trim();
  if (!text) return null;

  const explicitName = text.match(EXPLICIT_SKILL_PATTERN)?.[1]?.trim();
  const skill = explicitName
    ? findSkillByName(explicitName, candidates)
    : candidates.find((candidate) =>
        candidate.naturalLanguageTriggers.some((trigger) => matchesNaturalLanguageTrigger(text, trigger))
      );
  if (!skill) return null;

  const operation = resolveOperation(text, skill, Boolean(explicitName));
  const intervalMinutes = operation === "start" ? resolveIntervalMinutes(text, skill) : undefined;
  return { skill, operation, intervalMinutes, explicit: Boolean(explicitName) };
}

export function isSkillUrlAllowed(skill: BuiltInSkillDefinition, pageUrl: string): boolean {
  let url: URL;
  try {
    url = new URL(pageUrl);
  } catch {
    return false;
  }
  return skill.allowedMatches.some((pattern) => matchesUrlPattern(url, pattern));
}

function findSkillByName(name: string, candidates: BuiltInSkillDefinition[]): BuiltInSkillDefinition | undefined {
  const normalized = name.toLocaleLowerCase();
  return candidates.find(
    (skill) =>
      skill.id.toLocaleLowerCase() === normalized ||
      skill.name.toLocaleLowerCase() === normalized ||
      skill.aliases.some((alias) => alias.toLocaleLowerCase() === normalized)
  );
}

function matchesNaturalLanguageTrigger(text: string, trigger: string): boolean {
  const cleanTrigger = trigger.trim();
  if (!cleanTrigger || !text.includes(cleanTrigger)) return false;
  if (text === cleanTrigger) return true;
  if (/[?？\n]/u.test(text) || /(为什么|原因|原理|怎么回事|如何理解|请解释|请分析|帮我写|起草)/u.test(text)) {
    return false;
  }
  const stripped = text
    .replace(cleanTrigger, "")
    .replace(/(?:每隔?|间隔)?\s*\d+(?:\.\d+)?\s*(?:秒|分钟|小时|时)(?:执行|运行|一次)?/gu, "")
    .replace(/(?:请|帮我|立即|马上|现在|开启|启动|开始|执行|运行|停止|关闭|取消|终止|不再|查看|查询|检查|一下|当前页?|状态|情况)/gu, "")
    .replace(/[\s，,。；;：:!！]/gu, "");
  return stripped.length <= 10;
}

function resolveOperation(text: string, skill: BuiltInSkillDefinition, explicit = false): SkillOperation {
  if (/(停止|关闭|取消|终止|不再)/u.test(text)) return "stop";
  if (explicit && /(开启|启动|开始执行|立即执行)/u.test(text)) return skill.schedule ? "start" : "run";
  if (/(状态|情况|是否运行|是否开启|查看)/u.test(text) && !skill.naturalLanguageTriggers.some((item) => item === text)) {
    return "status";
  }
  return skill.schedule ? "start" : "run";
}

function resolveIntervalMinutes(text: string, skill: BuiltInSkillDefinition): number | undefined {
  if (!skill.schedule) return undefined;
  const seconds = text.match(/(?:每隔?|间隔)?\s*(\d+(?:\.\d+)?)\s*秒/u)?.[1];
  const minutes = text.match(/(?:每隔?|间隔)?\s*(\d+(?:\.\d+)?)\s*分钟/u)?.[1];
  const hours = text.match(/(?:每隔?|间隔)?\s*(\d+(?:\.\d+)?)\s*(?:小时|时)/u)?.[1];
  const parsed = seconds
    ? Number(seconds) / 60
    : minutes
      ? Number(minutes)
      : hours
        ? Number(hours) * 60
        : skill.schedule.defaultIntervalMinutes;
  if (!Number.isFinite(parsed)) return skill.schedule.defaultIntervalMinutes;
  return Math.min(
    skill.schedule.maxIntervalMinutes,
    Math.max(skill.schedule.minIntervalMinutes, parsed)
  );
}

function matchesUrlPattern(url: URL, pattern: string): boolean {
  if (pattern === "<all_urls>") return url.protocol === "http:" || url.protocol === "https:";
  const match = pattern.match(/^(https?|\*):\/\/([^/]+)(\/.*)$/u);
  if (!match) return false;
  const [, scheme, hostPattern, pathPattern] = match;
  if (scheme !== "*" && `${scheme}:` !== url.protocol) return false;
  const hostMatches =
    hostPattern === "*" ||
    hostPattern === url.hostname ||
    (hostPattern.startsWith("*.") &&
      (url.hostname === hostPattern.slice(2) || url.hostname.endsWith(`.${hostPattern.slice(2)}`)));
  if (!hostMatches) return false;
  const pathRegex = new RegExp(`^${escapeRegExp(pathPattern).replace(/\*/g, ".*")}$`);
  return pathRegex.test(`${url.pathname}${url.search}`);
}

function escapeRegExp(value: string): string {
  return value.replace(/[|\\{}()[\]^$+?.]/g, "\\$&");
}
