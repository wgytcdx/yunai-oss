#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const DIGEST_SALT = "yunai-public-audit-v1:";

// Irreversible salted SHA-256 digests of instance-specific usernames, real names, phone/QQ numbers,
// historical enterprise domains/IPs, removed telemetry vendor names, and synthetic test canaries.
const FORBIDDEN_DIGESTS = new Set([
  "c3f579de10fb2a8d0f0246af8a4acb6dc17f50d43b9a8e9eea255bdd288f50a8",
  "2304d1b8ee9ae0fe42141a23f95d4d0f51169a8a6327ad7854101c047b1a266d",
  "45f1dbca922dd3dc35604ca01db203cae6ac4850583c4edaa2f5082a89ef30a9",
  "f94a06378907341c2804cdf50d6213920ec37cc0230389cf65c1b5f85272bf64",
  "b8615b7e01efceb8dbf65aa8a46cd99b97ab49827decd4a94b3f942aa3a08209",
  "f05a24e8623ea45b563867ed952c3a74deb482d124da0937a2ff1e266a0306a7",
  "96432c2d4d914102285c9e941eb5d9bcad06f466dcba68d4377800409c7780af",
  "bbbb546087a968b59358e9f7586e456a704598fe2d4709d1df5844d0275b5474",
  "b768627d7e9291227775d746b9b6ff4016539a0e452e3442369f0841d17455bd",
  "eff76c6874c8d13d8247b1132982e17c3f12991f57d459e5d5354695675278f6",
  "8aa31c483a32b4226bcccfefe178880ed93dcaaaf56e403dd469947e1ad0ec64",
  "81c847c581a82d36562545f8f3e1f6af1c872e0dc46fa1a772c7f8ddba21e241"
]);

const FORBIDDEN_CJK2_DIGESTS = new Set([
  "86125ff3e8fce88c0bc43268b07439f254681510de7e3efd16f6c1c29ac43995"
]);

const BINARY_EXT_RE = /\.(?:png|jpe?g|webp|gif|ico|wasm|gz|jar|keystore|apk|zip|crx|pdf|mp4|mov|woff2?|ttf|xlsx)$/i;

function createDigestCache() {
  const memo = new Map();
  return (raw) => {
    const key = String(raw).toLowerCase();
    let val = memo.get(key);
    if (val === undefined) {
      val = createHash("sha256").update(DIGEST_SALT + key).digest("hex");
      if (memo.size > 50000) memo.clear();
      memo.set(key, val);
    }
    return val;
  };
}

export function loadOssIgnoreEntries(repoDir) {
  const ignoreFile = path.join(repoDir, ".ossignore");
  if (!fs.existsSync(ignoreFile)) return [];
  return fs
    .readFileSync(ignoreFile, "utf8")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

export function matchesOssIgnore(relPath, entries) {
  for (const p of entries) {
    if (p.endsWith("/") ? relPath.startsWith(p) : relPath === p) return true;
  }
  return false;
}

export function scanCustomIdentityInText(label, text, hashFn = createDigestCache()) {
  const hits = [];
  const lines = text.split("\n");
  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx];
    let matched = false;

    for (const m of line.matchAll(/[a-z0-9]+(?:[.-][a-z0-9]+)*/gi)) {
      const full = m[0];
      if (full.length >= 4 && FORBIDDEN_DIGESTS.has(hashFn(full))) {
        matched = true;
        break;
      }
      if (/[.-]/.test(full)) {
        for (const part of full.split(/[.-]/)) {
          if (part.length >= 4 && FORBIDDEN_DIGESTS.has(hashFn(part))) {
            matched = true;
            break;
          }
        }
        if (matched) break;
      }
    }

    if (!matched) {
      for (const m of line.matchAll(/[\u4e00-\u9fff]{2,}/g)) {
        const run = m[0];
        for (let i = 0; i <= run.length - 2; i += 1) {
          if (FORBIDDEN_CJK2_DIGESTS.has(hashFn(run.slice(i, i + 2)))) {
            matched = true;
            break;
          }
          if (i <= run.length - 3 && FORBIDDEN_DIGESTS.has(hashFn(run.slice(i, i + 3)))) {
            matched = true;
            break;
          }
          if (i <= run.length - 4 && FORBIDDEN_DIGESTS.has(hashFn(run.slice(i, i + 4)))) {
            matched = true;
            break;
          }
        }
        if (matched) break;
      }
    }

    if (matched) {
      hits.push(`${label}:${idx + 1}`);
      if (hits.length >= 8) break;
    }
  }
  return hits;
}

function scanPathCustomNames(filePath, hashFn) {
  return scanCustomIdentityInText(filePath, filePath, hashFn).length > 0;
}

function readGitBlobsBatch(repoDir, shas) {
  const result = new Map();
  if (!shas.length) return result;
  const out = execFileSync("git", ["-C", repoDir, "cat-file", "--batch"], {
    input: `${shas.join("\n")}\n`,
    maxBuffer: 128 * 1024 * 1024,
    stdio: ["pipe", "pipe", "pipe"]
  });
  let offset = 0;
  while (offset < out.length) {
    const nl = out.indexOf(0x0a, offset);
    if (nl < 0) break;
    const header = out.subarray(offset, nl).toString("utf8");
    offset = nl + 1;
    const parts = header.trim().split(" ");
    const sha = parts[0];
    if (parts[1] === "missing") continue;
    const size = Number(parts[2]) || 0;
    const body = out.subarray(offset, offset + size);
    offset += size + 1;
    result.set(sha, body);
  }
  return result;
}

export function auditPublicRepository({ repoDir = process.cwd(), worktreeOnly = false } = {}) {
  const run = (args) =>
    execFileSync("git", ["-C", repoDir, ...args], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"]
    });

  const hashFn = createDigestCache();
  const forbiddenPath =
    /^(?:eval(?:\/|$)|\.codex(?:\/|$)|yunai-demo-video(?:\/|$)|release-artifacts(?:\/|$)|(?:^|\/)(?:config|local|credentials|secrets?)\.json$|(?:^|\/).*\.(?:zip|crx|pem|key|xlsx|sqlite|sqlite-wal|sqlite-shm|log))$/i;

  const secretText =
    /(?:\b(?:sk-(?!synthetic-|mock-|fake-|test-|demo-|example-|fixture-|live-secret\b|old\b|secret\b|123456\b)|sk-ant-(?!api03-test|test|mock|example)|ghp_|github_pat_|xox[baprs]-|AIza[0-9A-Za-z_-]{20,})[-_A-Za-z0-9]{12,}\b|\bBearer\s+(?!forbidden\b|sk-123456\b|<|\$\{)[A-Za-z0-9._~+/=-]{20,}\b|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)/i;

  const privacyText =
    /(?:\b(?:oc|ou)_[0-9a-f]{20,}\b|\b12\.99\.\d{1,3}\.\d{1,3}\b|\b100\.(?:6[5-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.\d{1,3}\.\d{1,3}\b|\/Users\/(?!example\b|demo\b|foo\b|user\b|me\b)[A-Za-z0-9_-]{3,}\/|(?<![a-z0-9._%+-])(?!fixture|someone\.else|example|demo|user)[a-z0-9._%+-]{3,}@(?:gmail|outlook|hotmail|qq|163|126)\.com\b)/i;

  const requiredFiles = [
    "LICENSE",
    "SECURITY.md",
    "CONTRIBUTING.md",
    "CODE_OF_CONDUCT.md",
    "THIRD_PARTY_NOTICES.md",
    "README.md",
    "README.en.md",
    "llms.txt",
    ".github/workflows/chrome-extension.yml"
  ];

  const findings = [];

  for (const reqFile of requiredFiles) {
    if (!fs.existsSync(path.join(repoDir, reqFile))) {
      findings.push({ revision: "WORKTREE", type: "missing-governance-file", file: reqFile });
    }
  }

  if (worktreeOnly) {
    const ossIgnore = loadOssIgnoreEntries(repoDir);
    const tracked = run(["ls-files", "-z"])
      .split("\0")
      .filter((f) => f && !matchesOssIgnore(f, ossIgnore));

    const secretHits = [];
    const privacyHits = [];
    const customHits = [];

    for (const file of tracked) {
      const fullPath = path.join(repoDir, file);
      if (!fs.existsSync(fullPath)) continue;
      if (forbiddenPath.test(file)) {
        findings.push({ revision: "WORKTREE", type: "forbidden-path", file });
      }
      if (scanPathCustomNames(file, hashFn)) {
        customHits.push(`${file}:path`);
      }
      if (BINARY_EXT_RE.test(file)) continue;
      let text = "";
      try {
        const buf = fs.readFileSync(fullPath);
        if (buf.includes(0)) continue;
        text = buf.toString("utf8");
      } catch {
        continue;
      }
      if (!file.endsWith(".md") && secretHits.length < 8 && secretText.test(text)) {
        secretHits.push(file);
      }
      if (privacyHits.length < 8 && privacyText.test(text)) {
        privacyHits.push(file);
      }
      if (customHits.length < 8) {
        customHits.push(...scanCustomIdentityInText(file, text, hashFn));
      }
    }

    if (secretHits.length) findings.push({ revision: "WORKTREE", type: "secret-pattern", detail: secretHits.slice(0, 8) });
    if (privacyHits.length) findings.push({ revision: "WORKTREE", type: "privacy-pattern", detail: privacyHits.slice(0, 8) });
    if (customHits.length) findings.push({ revision: "WORKTREE", type: "custom-identity-digest", detail: customHits.slice(0, 8) });
    return { ok: findings.length === 0, revisions: 1, findings };
  }

  const revisions = run(["rev-list", "--all"]).trim().split(/\s+/).filter(Boolean);

  // Audit all commit authors, emails, and commit messages in full-history mode
  if (revisions.length > 0) {
    const commitMeta = run(["log", "--all", "--format=%H%x09%an <%ae>%x09%cn <%ce>%x09%B%x00"]);
    for (const rawCommit of commitMeta.split("\0").filter((s) => s.trim())) {
      const firstTab = rawCommit.indexOf("\t");
      const sha = firstTab > 0 ? rawCommit.slice(0, firstTab).trim() : "COMMIT";
      const metaBody = firstTab > 0 ? rawCommit.slice(firstTab + 1) : rawCommit;
      if (privacyText.test(metaBody)) {
        findings.push({ revision: sha, type: "commit-metadata-privacy", detail: "Commit author/message matched privacy pattern" });
      }
      const metaCustom = scanCustomIdentityInText(`commit:${sha.slice(0, 8)}`, metaBody, hashFn);
      if (metaCustom.length) {
        findings.push({ revision: sha, type: "commit-metadata-identity", detail: metaCustom.slice(0, 4) });
      }
    }
  }

  const auditedBlobs = new Map();

  for (const revision of revisions) {
    const entries = run(["ls-tree", "-r", "-z", revision]).split("\0").filter(Boolean);
    const revSecretHits = [];
    const revPrivacyHits = [];
    const revCustomHits = [];
    const parsedEntries = [];
    const missingShas = new Set();

    for (const entry of entries) {
      const tabIdx = entry.indexOf("\t");
      if (tabIdx < 0) continue;
      const meta = entry.slice(0, tabIdx).trim().split(/\s+/);
      const blobSha = meta[2];
      const file = entry.slice(tabIdx + 1);
      parsedEntries.push({ blobSha, file });
      if (!BINARY_EXT_RE.test(file) && !auditedBlobs.has(blobSha)) missingShas.add(blobSha);
    }

    if (missingShas.size > 0) {
      const batchBuffers = readGitBlobsBatch(repoDir, [...missingShas]);
      for (const sha of missingShas) {
        const buf = batchBuffers.get(sha);
        const text = buf && !buf.includes(0) ? buf.toString("utf8") : null;
        auditedBlobs.set(
          sha,
          text === null
            ? { binary: true }
            : {
                binary: false,
                hasSecret: secretText.test(text),
                hasPrivacy: privacyText.test(text),
                customLines: scanCustomIdentityInText("blob", text, hashFn)
              }
        );
      }
    }

    for (const { blobSha, file } of parsedEntries) {
      if (forbiddenPath.test(file)) {
        findings.push({ revision, type: "forbidden-path", file });
      }
      if (scanPathCustomNames(file, hashFn)) {
        revCustomHits.push(`${file}:path`);
      }
      if (BINARY_EXT_RE.test(file)) continue;
      const cached = auditedBlobs.get(blobSha);
      if (!cached || cached.binary) continue;
      if (!file.endsWith(".md") && cached.hasSecret && revSecretHits.length < 8) revSecretHits.push(file);
      if (cached.hasPrivacy && revPrivacyHits.length < 8) revPrivacyHits.push(file);
      if (cached.customLines.length && revCustomHits.length < 8) {
        revCustomHits.push(...cached.customLines.map((loc) => loc.replace(/^[^:]+:/, `${file}:`)));
      }
    }

    if (revSecretHits.length) findings.push({ revision, type: "secret-pattern", detail: revSecretHits.slice(0, 8) });
    if (revPrivacyHits.length) findings.push({ revision, type: "privacy-pattern", detail: revPrivacyHits.slice(0, 8) });
    if (revCustomHits.length) findings.push({ revision, type: "custom-identity-digest", detail: revCustomHits.slice(0, 8) });
  }

  return { ok: findings.length === 0, revisions: revisions.length, findings };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const worktreeOnly = args.includes("--worktree-only");
  const repoIdx = args.indexOf("--repo");
  const repoDir = repoIdx >= 0 && args[repoIdx + 1] ? path.resolve(args[repoIdx + 1]) : process.cwd();
  const result = auditPublicRepository({ repoDir, worktreeOnly });
  if (!result.ok) {
    console.error(JSON.stringify(result, null, 2));
    process.exitCode = 1;
  } else {
    console.log(JSON.stringify(result, null, 2));
  }
}
