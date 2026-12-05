import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

it("配套 DSH 网关通过协议、会话隔离和 HTTP 工具闭环自检", () => {
  const output = execFileSync(process.execPath, ["--test", "test/"], {
    cwd: fileURLToPath(new URL("./dsh-yunai-gateway/", import.meta.url)), encoding: "utf8"
  });
  expect(output).toContain("# fail 0");
  expect(output).not.toContain("# tests 0");
});
