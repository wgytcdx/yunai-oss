import { cp, mkdir, readFile, readdir } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));
const skillsRoot = join(projectRoot, "skills");
const outputRoot = join(projectRoot, "dist/skills");
await mkdir(outputRoot, { recursive: true });

const entries = await readdir(skillsRoot, { withFileTypes: true });
let count = 0;
for (const entry of entries.filter((item) => item.isDirectory() && !item.name.startsWith("_"))) {
  const directory = join(skillsRoot, entry.name);
  const manifest = JSON.parse(await readFile(join(directory, "skill.json"), "utf8"));
  const source = resolve(directory, manifest.entry);
  const targetDirectory = join(outputRoot, manifest.id);
  const target = join(targetDirectory, manifest.entry);
  await mkdir(dirname(target), { recursive: true });
  await cp(source, target);
  try {
    await cp(join(directory, "SKILL.md"), join(targetDirectory, "SKILL.md"));
  } catch {
    // SKILL.md 可选；目录型 Skill 通常都会提供。
  }
  count += 1;
}


for (const entry of entries.filter((item) => item.isFile() && item.name.endsWith(".js") && !item.name.startsWith("_"))) {
  const source = join(skillsRoot, entry.name);
  const content = await readFile(source, "utf8");
  const match = content.match(/^\s*\/\*\s*@yunai-skill\s*([\s\S]*?)\*\//u);
  if (!match) throw new Error(`${source} 缺少文件头 /* @yunai-skill { ... } */`);
  const manifest = JSON.parse(match[1]);
  const targetDirectory = join(outputRoot, manifest.id);
  await mkdir(targetDirectory, { recursive: true });
  await cp(source, join(targetDirectory, entry.name));
  count += 1;
}

console.log(`已复制 ${count} 个项目内置 Skill 脚本到 dist/skills`);
