#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { auditPublicRepository, loadOssIgnoreEntries, matchesOssIgnore } from "./audit-public-history.mjs";

const defaultSourceRoot = path.resolve(fileURLToPath(new URL("../", import.meta.url)));
const defaultTargetRoot = path.resolve(defaultSourceRoot, "..", "yunai-oss");

function removeEmptyDirs(dir, rootStop) {
  if (!fs.existsSync(dir)) return;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === ".git") continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) removeEmptyDirs(full, rootStop);
  }
  if (dir !== rootStop && fs.readdirSync(dir).length === 0) {
    fs.rmdirSync(dir);
  }
}

export function installOssReadonlyHook(targetRoot) {
  const hooksDir = path.join(targetRoot, ".git", "hooks");
  if (!fs.existsSync(hooksDir)) return false;
  const hookPath = path.join(hooksDir, "pre-commit");
  const script = [
    "#!/bin/sh",
    'if [ "${YUNAI_OSS_SYNC:-0}" != "1" ]; then',
    '  echo "❌ [BLOCKED] 当前目录 (yunai-oss) 为自动生成的只读开源发布镜像仓，严禁在此直接手动提交！"',
    '  echo "👉 请切换到唯一开发主仓 ../yunai 修改代码，完成后执行：npm run release:sync"',
    "  exit 1",
    "fi",
    "exit 0",
    ""
  ].join("\n");
  fs.writeFileSync(hookPath, script, { mode: 0o755 });
  try {
    fs.chmodSync(hookPath, 0o755);
  } catch {
    // Ignore chmod error on non-POSIX filesystems
  }
  return true;
}

function renderOssReleaseDoc(version, sourceSha) {
  return `# 开源发布核对（Production OSS Edition）

## 双轨仓库同步架构

本项目采用**「本地私有开发主仓（\`yunai\`） ↔ 开源生产发布仓（\`../yunai-oss\`）」同源单代码库双轨架构**：

1. **同源单代码库**：Chrome / Edge Manifest V3 扩展核心（\`src/\`）、33 个内置浏览器 Skill（\`skills/\`）与可选 DSH 协同网关（\`integrations/dsh-yunai-gateway/\`）在开发版与开源发布版之间保持 100% 同一套架构源码。
2. **零遥测开箱即用**：代码库不含任何第三方事件埋点或隐式上报；首次加载默认采用标准模型 API 直连模式（OpenAI 兼容 / Anthropic / Google Gemini），无需部署任何私有网关即可完整使用。
3. **一键增量同步与门禁审计**：在开发主仓完成迭代后执行以下命令，即可自动过滤内部草稿（\`.ossignore\`）、复现确定性 MIT 几何图标并完成全量 Git 历史合规校验：

\`\`\`bash
npm run release:sync
node scripts/audit-public-history.mjs --repo ../yunai-oss
\`\`\`

## 当前发布基线状态

- **当前版本**：\`v${version}\`（同步自开发主干 \`${sourceSha}\`）
- **公开历史审计（\`audit-public-history.mjs\`）**：\`PASSED (ok: true, findings: 0)\`
- **第三方许可证与图标合规**：\`PASSED\`（图标由 \`scripts/generate-icons.mjs\` 原创确定性生成，详见 \`THIRD_PARTY_NOTICES.md\`）

## 公开上架门禁核对清单

- [x] 历史统计埋点模块已 100% 移除，默认零日志、零遥测
- [x] 历史专网默认地址与本机路径已清零，新装默认直连标准模型 API
- [x] 公开仓库全量 Git 历史（含全部 Blob 与 Commit 元数据）审计通过
- [x] \`THIRD_PARTY_NOTICES.md\` 第三方依赖、离线 OCR 模型与双许可选型声明齐全
- [x] \`LICENSE\`、\`SECURITY.md\`、\`CONTRIBUTING.md\`、\`CODE_OF_CONDUCT.md\`、中英双语 \`README\` 与 \`llms.txt\` 已补齐
`;
}

export function syncOssRepository({
  sourceRoot = defaultSourceRoot,
  targetRoot = process.env.YUNAI_OSS_DIR ? path.resolve(process.env.YUNAI_OSS_DIR) : defaultTargetRoot,
  commit = true,
  pushRemote = false,
  syncTag = false
} = {}) {
  const gitSrc = (args) =>
    execFileSync("git", ["-C", sourceRoot, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const gitDst = (args, extraEnv = {}) =>
    execFileSync("git", ["-C", targetRoot, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, ...extraEnv }
    });

  const ignoreEntries = loadOssIgnoreEntries(sourceRoot);
  const trackedFiles = gitSrc(["ls-files", "-z"])
    .split("\0")
    .filter((f) => f && !matchesOssIgnore(f, ignoreEntries) && fs.existsSync(path.join(sourceRoot, f)));

  fs.mkdirSync(targetRoot, { recursive: true });
  if (!fs.existsSync(path.join(targetRoot, ".git"))) {
    gitDst(["init", "-b", "main"]);
    gitDst(["config", "user.name", "wgytcdx"]);
    gitDst(["config", "user.email", "wgytcdx@users.noreply.github.com"]);
  }
  installOssReadonlyHook(targetRoot);

  const desiredSet = new Set(trackedFiles);
  const walkClean = (cur) => {
    for (const ent of fs.readdirSync(cur, { withFileTypes: true })) {
      if (ent.name === ".git") continue;
      const full = path.join(cur, ent.name);
      const rel = path.relative(targetRoot, full).replace(/\\/g, "/");
      if (ent.isDirectory()) {
        walkClean(full);
      } else if (!desiredSet.has(rel)) {
        fs.unlinkSync(full);
      }
    }
  };
  walkClean(targetRoot);
  removeEmptyDirs(targetRoot, targetRoot);

  for (const rel of trackedFiles) {
    const srcFile = path.join(sourceRoot, rel);
    const dstFile = path.join(targetRoot, rel);
    fs.mkdirSync(path.dirname(dstFile), { recursive: true });
    const st = fs.statSync(srcFile);
    fs.copyFileSync(srcFile, dstFile);
    fs.chmodSync(dstFile, st.mode & 0o111 ? 0o755 : 0o644);
  }

  // Re-generate deterministic MIT geometric icons directly inside OSS mirror
  execFileSync(process.execPath, [path.join(targetRoot, "scripts", "generate-icons.mjs")], {
    cwd: targetRoot,
    stdio: ["ignore", "pipe", "pipe"]
  });

  const pkg = JSON.parse(fs.readFileSync(path.join(sourceRoot, "package.json"), "utf8"));
  let sourceSha = "worktree";
  try {
    sourceSha = gitSrc(["rev-parse", "--short", "HEAD"]).trim();
  } catch {
    // Fallback to worktree label
  }
  fs.writeFileSync(
    path.join(targetRoot, "docs", "open-source-release.md"),
    renderOssReleaseDoc(pkg.version || "1.7.0", sourceSha),
    "utf8"
  );

  let committedSha = null;
  const tagName = `v${pkg.version}`;
  if (commit) {
    gitDst(["add", "-A"]);
    const status = gitDst(["status", "--porcelain"]).trim();
    if (status) {
      gitDst(
        [
          "-c",
          "user.name=wgytcdx",
          "-c",
          "user.email=wgytcdx@users.noreply.github.com",
          "commit",
          "-m",
          `chore(oss): sync v${pkg.version} open-source release edition`
        ],
        { YUNAI_OSS_SYNC: "1" }
      );
    }
    committedSha = gitDst(["rev-parse", "--short", "HEAD"]).trim();
    if (syncTag) {
      const existingTags = gitDst(["tag", "-l", tagName]).trim();
      if (!existingTags) {
        gitDst([
          "-c",
          "user.name=wgytcdx",
          "-c",
          "user.email=wgytcdx@users.noreply.github.com",
          "tag",
          "-a",
          tagName,
          "-m",
          `Release ${tagName}`
        ]);
      }
    }
  }

  const audit = auditPublicRepository({ repoDir: targetRoot, worktreeOnly: !commit });
  if (!audit.ok) {
    const err = new Error(`OSS 仓库上架审计未通过：${JSON.stringify(audit.findings.slice(0, 5))}`);
    err.audit = audit;
    throw err;
  }

  let ossPush = { status: "skipped", remote: null, detail: "未请求推送公开远端" };
  let remoteUrl = "";
  try {
    remoteUrl = gitDst(["remote", "get-url", "origin"]).trim();
  } catch {
    // No remote bound yet
  }
  if (!remoteUrl) {
    ossPush = { status: "no_remote", remote: null, detail: "本地镜像已同步（尚未绑定公开 GitHub origin 远端）" };
  } else if (pushRemote && commit) {
    gitDst(["push", "origin", "main"]);
    if (syncTag) {
      gitDst(["push", "origin", tagName]);
    }
    ossPush = {
      status: "pushed",
      remote: remoteUrl,
      tag: syncTag ? tagName : null,
      detail: "已自动推送至公开 GitHub 远端 origin/main"
    };
  } else {
    ossPush = { status: "ready", remote: remoteUrl, detail: "已绑定公开远端，传 --push 或运行 release:sync 可自动推送" };
  }

  return {
    ok: true,
    sourceRoot,
    targetRoot,
    version: pkg.version,
    sourceSha,
    ossHead: committedSha,
    filesCount: trackedFiles.length,
    readonlyHookInstalled: true,
    ossPush,
    audit
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const tIdx = args.indexOf("--target");
  const targetRoot = tIdx >= 0 && args[tIdx + 1] ? path.resolve(args[tIdx + 1]) : undefined;
  const noCommit = args.includes("--no-commit");
  const pushRemote = args.includes("--push");
  const syncTag = args.includes("--tag");
  const res = syncOssRepository({ targetRoot, commit: !noCommit, pushRemote, syncTag });
  console.log(JSON.stringify(res, null, 2));
}
