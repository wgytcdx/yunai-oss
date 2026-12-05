#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import JSZip from "jszip";

const repoRoot = path.resolve(fileURLToPath(new URL("../", import.meta.url)));
const distDir = path.join(repoRoot, "dist");
const outDir = path.join(repoRoot, "release-artifacts");
const FIXED_DATE = new Date("2026-01-01T00:00:00.000Z");

function collectFiles(rootDir, curDir = rootDir, acc = []) {
  for (const ent of fs.readdirSync(curDir, { withFileTypes: true })) {
    if (ent.name === ".DS_Store") continue;
    const full = path.join(curDir, ent.name);
    if (ent.isDirectory()) {
      collectFiles(rootDir, full, acc);
    } else if (ent.isFile()) {
      acc.push(path.relative(rootDir, full).replace(/\\/g, "/"));
    }
  }
  return acc.sort();
}

export async function packExtensionZip({
  sourceDistDir = distDir,
  outputDir = outDir
} = {}) {
  if (!fs.existsSync(path.join(sourceDistDir, "manifest.json"))) {
    throw new Error(`未找到构建产物 ${sourceDistDir}/manifest.json，请先运行 npm run build`);
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  const manifest = JSON.parse(fs.readFileSync(path.join(sourceDistDir, "manifest.json"), "utf8"));
  if (manifest.version !== pkg.version) {
    throw new Error(`版本不一致：dist/manifest.json (${manifest.version}) !== package.json (${pkg.version})`);
  }

  const zip = new JSZip();
  const files = collectFiles(sourceDistDir);
  for (const rel of files) {
    const data = fs.readFileSync(path.join(sourceDistDir, rel));
    zip.file(rel, data, { date: FIXED_DATE, compression: "DEFLATE", compressionOptions: { level: 9 } });
  }

  fs.mkdirSync(outputDir, { recursive: true });
  const filename = `yunai-v${pkg.version}-chrome-mv3.zip`;
  const zipPath = path.join(outputDir, filename);
  const buffer = await zip.generateAsync({ type: "nodebuffer", platform: "UNIX" });
  fs.writeFileSync(zipPath, buffer);
  return { ok: true, version: pkg.version, filesCount: files.length, bytes: buffer.length, zipPath };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  packExtensionZip()
    .then((res) => console.log(JSON.stringify(res, null, 2)))
    .catch((err) => {
      console.error(err.message || err);
      process.exitCode = 1;
    });
}
