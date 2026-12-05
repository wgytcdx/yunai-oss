#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { auditPublicRepository } from "./audit-public-history.mjs";
import { syncOssRepository } from "./oss-sync.mjs";

const defaultRepoRoot = path.resolve(fileURLToPath(new URL("../", import.meta.url)));

function readText(repoRoot, relPath) {
  const full = path.join(repoRoot, relPath);
  if (!fs.existsSync(full)) return null;
  return fs.readFileSync(full, "utf8");
}

export function verifyReleaseConsistency({ repoRoot = defaultRepoRoot, checkWorktreeAudit = true } = {}) {
  const mismatches = [];
  const pkgRaw = readText(repoRoot, "package.json");
  const pkg = pkgRaw ? JSON.parse(pkgRaw) : {};
  const expected = String(pkg.version || "").trim();
  if (!/^\d+\.\d+\.\d+$/.test(expected)) {
    mismatches.push({ file: "package.json", issue: `无效版本号 "${expected}"` });
  }

  const lockRaw = readText(repoRoot, "package-lock.json");
  if (!lockRaw) {
    mismatches.push({ file: "package-lock.json", issue: "文件缺失" });
  } else {
    const lock = JSON.parse(lockRaw);
    if (lock.version !== expected) {
      mismatches.push({ file: "package-lock.json (version)", expected, actual: lock.version });
    }
    const rootPkgVer = lock.packages?.[""]?.version;
    if (rootPkgVer !== expected) {
      mismatches.push({ file: 'package-lock.json (packages[""].version)', expected, actual: rootPkgVer });
    }
  }

  const manifestRaw = readText(repoRoot, "public/manifest.json");
  if (!manifestRaw) {
    mismatches.push({ file: "public/manifest.json", issue: "文件缺失" });
  } else {
    const manifest = JSON.parse(manifestRaw);
    if (manifest.version !== expected) {
      mismatches.push({ file: "public/manifest.json", expected, actual: manifest.version });
    }
  }

  const readme = readText(repoRoot, "README.md") || "";
  const zhBadgeVer = readme.match(/badge\/version-v([0-9.]+)-/)?.[1] || null;
  if (zhBadgeVer !== expected) {
    mismatches.push({ file: "README.md (顶部版本徽章)", expected, actual: zhBadgeVer });
  }
  const zhTextVer = readme.match(/当前版本[：:]\s*\*\*v?([0-9.]+)\*\*/)?.[1] || null;
  if (zhTextVer !== expected) {
    mismatches.push({ file: "README.md (当前版本声明)", expected, actual: zhTextVer });
  }

  const readmeEn = readText(repoRoot, "README.en.md");
  if (!readmeEn) {
    mismatches.push({ file: "README.en.md", issue: "英文说明文档缺失" });
  } else {
    const enBadgeVer = readmeEn.match(/badge\/version-v([0-9.]+)-/)?.[1] || null;
    if (enBadgeVer !== expected) {
      mismatches.push({ file: "README.en.md (顶部版本徽章)", expected, actual: enBadgeVer });
    }
  }

  const changelog = readText(repoRoot, "CHANGELOG.md") || "";
  if (!new RegExp(`^##\\s+v?${expected.replace(/\./g, "\\.")}\\b`, "m").test(changelog)) {
    mismatches.push({ file: "CHANGELOG.md", expected: `## ${expected} - YYYY-MM-DD`, actual: "缺少当前版本的 Changelog 标题" });
  }

  const gwPkgRaw = readText(repoRoot, "integrations/dsh-yunai-gateway/package.json");
  const gwReadme = readText(repoRoot, "integrations/dsh-yunai-gateway/README.md") || "";
  if (gwPkgRaw) {
    const gwPkg = JSON.parse(gwPkgRaw);
    const gwVer = String(gwPkg.version || "").trim();
    const gwReadmeVer = gwReadme.match(/^#\s+dsh-yunai-gateway\s+([0-9.]+)/m)?.[1] || null;
    if (gwReadmeVer !== gwVer) {
      mismatches.push({
        file: "integrations/dsh-yunai-gateway/README.md",
        expected: gwVer,
        actual: gwReadmeVer
      });
    }
  }

  let audit = { ok: true, findings: [] };
  if (checkWorktreeAudit && fs.existsSync(path.join(repoRoot, ".git"))) {
    audit = auditPublicRepository({ repoDir: repoRoot, worktreeOnly: true });
    if (!audit.ok) {
      mismatches.push({ file: "audit-public-history (worktree)", issue: audit.findings });
    }
  }

  return {
    ok: mismatches.length === 0,
    version: expected,
    mismatches,
    worktreeAuditOk: audit.ok
  };
}

export function runFullReleaseSync({
  repoRoot = defaultRepoRoot,
  ossTargetRoot = process.env.YUNAI_OSS_DIR
    ? path.resolve(process.env.YUNAI_OSS_DIR)
    : path.resolve(repoRoot, "..", "yunai-oss"),
  checkOnly = false,
  pushDev = true,
  pushOss = true,
  syncTag = false
} = {}) {
  const git = (args) =>
    execFileSync("git", ["-C", repoRoot, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

  const consistency = verifyReleaseConsistency({ repoRoot, checkWorktreeAudit: true });
  if (!consistency.ok) {
    const err = new Error(
      `发布前一致性与隐私门禁未通过（共 ${consistency.mismatches.length} 项不一致）：\n${JSON.stringify(consistency.mismatches, null, 2)}`
    );
    err.consistency = consistency;
    throw err;
  }
  if (checkOnly) {
    return { ok: true, mode: "check_only", consistency };
  }

  const dirty = git(["status", "--porcelain"]).trim();
  if (dirty) {
    throw new Error(`开发主仓存在未提交改动，请先完成 git commit 后再运行 release:sync：\n${dirty}`);
  }

  const branch = git(["rev-parse", "--abbrev-ref", "HEAD"]).trim() || "master";
  let devPush = { status: "skipped", head: git(["rev-parse", "--short", "HEAD"]).trim(), branch };
  if (pushDev) {
    let hasOrigin = false;
    try {
      hasOrigin = Boolean(git(["remote", "get-url", "origin"]).trim());
    } catch {
      // No origin configured
    }
    if (hasOrigin) {
      git(["push", "origin", branch]);
      devPush = { status: "pushed", head: git(["rev-parse", "--short", "HEAD"]).trim(), remote: `origin/${branch}` };
    }
  }

  const ossSync = syncOssRepository({
    sourceRoot: repoRoot,
    targetRoot: ossTargetRoot,
    commit: true,
    pushRemote: pushOss,
    syncTag
  });

  return {
    ok: true,
    version: consistency.version,
    devPush,
    ossSync: {
      targetRoot: ossSync.targetRoot,
      ossHead: ossSync.ossHead,
      filesCount: ossSync.filesCount,
      readonlyHookInstalled: ossSync.readonlyHookInstalled,
      ossPush: ossSync.ossPush,
      auditOk: ossSync.audit.ok
    }
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const checkOnly = argv.includes("--check");
  const noPushDev = argv.includes("--no-push-dev");
  const noPushOss = argv.includes("--no-push-oss");
  const syncTag = argv.includes("--tag");
  const tIdx = argv.indexOf("--target");
  const ossTargetRoot = tIdx >= 0 && argv[tIdx + 1] ? path.resolve(argv[tIdx + 1]) : undefined;

  try {
    const res = runFullReleaseSync({
      checkOnly,
      pushDev: !noPushDev,
      pushOss: !noPushOss,
      syncTag,
      ...(ossTargetRoot ? { ossTargetRoot } : {})
    });
    console.log(JSON.stringify(res, null, 2));
  } catch (err) {
    console.error(err.message || err);
    process.exitCode = 1;
  }
}
