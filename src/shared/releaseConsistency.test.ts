import { describe, expect, it } from "vitest";
// @ts-expect-error -- Node ESM release script verified directly by unit tests
import { verifyReleaseConsistency } from "../../scripts/release-sync.mjs";
// @ts-expect-error -- Node ESM public history audit script verified directly by unit tests
import { scanCustomIdentityInText } from "../../scripts/audit-public-history.mjs";

describe("开源发布锁步契约与零明文哈希门禁", () => {
  it("7 处版本号锁步契约与工作区公开合规审计全部通过", () => {
    const result = verifyReleaseConsistency({ checkWorktreeAudit: true });
    expect(result.mismatches).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.worktreeAuditOk).toBe(true);
  });

  it("加盐 SHA-256 身份摘要扫描能够拦截哨兵词且对正常开源文本零误报", () => {
    const canary = ["synthetic", "forbidden", "canary"].join("-");
    expect(scanCustomIdentityInText("canary.ts", `const token = '${canary}';`)).toEqual([
      "canary.ts:1"
    ]);
    expect(
      scanCustomIdentityInText("clean.ts", "const endpoint = 'https://api.openai.com/v1/chat/completions';")
    ).toEqual([]);
  });
});
