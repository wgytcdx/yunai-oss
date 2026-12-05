import { readFile, readdir, writeFile, mkdir } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));
const skillsRoot = join(projectRoot, "skills");
const outputFile = join(projectRoot, "src/generated/skillRegistry.ts");
const skillIdPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const entries = await readdir(skillsRoot, { withFileTypes: true });
const definitions = [];
const ids = new Set();

for (const entry of entries
  .filter((item) => (item.isDirectory() || (item.isFile() && item.name.endsWith(".js"))) && !item.name.startsWith("_"))
  .sort((a, b) => a.name.localeCompare(b.name))) {
  const directory = entry.isDirectory() ? join(skillsRoot, entry.name) : skillsRoot;
  const manifestPath = entry.isDirectory() ? join(directory, "skill.json") : join(skillsRoot, entry.name);
  const manifest = entry.isDirectory()
    ? JSON.parse(await readFile(manifestPath, "utf8"))
    : parseInlineManifest(await readFile(manifestPath, "utf8"), manifestPath, entry.name);
  validateManifest(manifest, manifestPath);
  if (ids.has(manifest.id)) throw new Error(`Skill id 重复：${manifest.id}`);
  ids.add(manifest.id);

  const sourceEntry = resolve(directory, manifest.entry);
  if (!isPathInside(directory, sourceEntry)) throw new Error(`Skill entry 越界：${manifestPath}`);
  await readFile(sourceEntry);
  // SKILL.md 由 scripts/copy-skills.mjs 拷贝至 dist/skills/<id>/SKILL.md，设置页按需读取，不打入全局注册表。
  definitions.push({
    ...manifest,
    entry: `skills/${manifest.id}/${manifest.entry.split(sep).join("/")}`
  });
}

const output = [
  "// 此文件由 scripts/generate-skills.mjs 生成，请勿手工编辑。",
  'import type { BuiltInSkillDefinition } from "../shared/skills";',
  "",
  `export const BUILT_IN_SKILLS: BuiltInSkillDefinition[] = ${JSON.stringify(definitions, null, 2)};`,
  ""
].join("\n");

await mkdir(dirname(outputFile), { recursive: true });
await writeFile(outputFile, output, "utf8");
console.log(`已生成 ${definitions.length} 个项目内置 Skill：${relative(projectRoot, outputFile)}`);

function validateManifest(manifest, manifestPath) {
  const requiredStrings = ["id", "name", "description", "runtime", "entry", "world"];
  for (const key of requiredStrings) {
    if (typeof manifest[key] !== "string" || !manifest[key].trim()) {
      throw new Error(`${manifestPath} 缺少字符串字段：${key}`);
    }
  }
  if (!skillIdPattern.test(manifest.id)) throw new Error(`${manifestPath} 的 id 必须使用小写短横线格式`);
  if (manifest.runtime !== "browser") throw new Error(`${manifestPath} 当前只允许 runtime=browser`);
  if (manifest.world !== "ISOLATED" && manifest.world !== "MAIN") {
    throw new Error(`${manifestPath} 的 world 只能是 ISOLATED 或 MAIN`);
  }
  for (const key of ["aliases", "naturalLanguageTriggers", "allowedMatches"]) {
    if (!Array.isArray(manifest[key]) || manifest[key].some((item) => typeof item !== "string")) {
      throw new Error(`${manifestPath} 的 ${key} 必须是字符串数组`);
    }
  }
  if (typeof manifest.requiresConfirmation !== "boolean") {
    throw new Error(`${manifestPath} 缺少布尔字段 requiresConfirmation`);
  }
  if (manifest.schedule) {
    for (const key of ["defaultIntervalMinutes", "minIntervalMinutes", "maxIntervalMinutes"]) {
      if (!Number.isFinite(manifest.schedule[key]) || manifest.schedule[key] <= 0) {
        throw new Error(`${manifestPath} 的 schedule.${key} 必须是正数`);
      }
    }
  }
}

function parseInlineManifest(source, manifestPath, filename) {
  const match = source.match(/^\s*\/\*\s*@yunai-skill\s*([\s\S]*?)\*\//u);
  if (!match) throw new Error(`${manifestPath} 缺少文件头 /* @yunai-skill { ... } */`);
  const manifest = JSON.parse(match[1]);
  return { ...manifest, entry: filename };
}

function isPathInside(parent, child) {
  const path = relative(parent, child);
  return path !== "" && !path.startsWith("..") && !path.startsWith(sep);
}
