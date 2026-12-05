import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const MAX_TOTAL_BYTES = 55 * 1024 * 1024;

async function sizeOf(path) {
  const info = await stat(path);
  if (info.isFile()) return info.size;
  const entries = await readdir(path);
  return entries.reduce(async (sumPromise, entry) => (await sumPromise) + (await sizeOf(join(path, entry))), Promise.resolve(0));
}

const total = await sizeOf(fileURLToPath(new URL("../dist", import.meta.url)));
if (total > MAX_TOTAL_BYTES) {
  throw new Error(`构建产物过大：${(total / 1024 / 1024).toFixed(1)}MB`);
}
console.log(`构建产物大小：${(total / 1024 / 1024).toFixed(1)}MB`);

const assets = fileURLToPath(new URL("../dist/assets/", import.meta.url));
const BUDGETS = {
  "frameBridge.js": 8 * 1024,
  "pageTools.js": 60 * 1024
};
for (const name of await readdir(assets)) {
  if (!/\.(?:m?js)$/u.test(name)) continue;
  const size = (await stat(join(assets, name))).size;
  const limit = name.startsWith("pdf.worker") ? 2500 * 1024 : (BUDGETS[name] ?? 550 * 1024);
  if (size > limit) throw new Error(`脚本文件超过 ${(limit / 1024).toFixed(0)} KiB：${name} (${(size / 1024).toFixed(1)} KiB)`);
}
