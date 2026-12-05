import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

it("配套 DSH 网关通过协议、会话隔离和 HTTP 工具闭环自检", () => {
  const cwd = fileURLToPath(new URL("./dsh-yunai-gateway/", import.meta.url));
  const files = readdirSync(join(cwd, "test"))
    .filter((name) => name.endsWith(".node.mjs"))
    .sort()
    .map((name) => join("test", name));
  const output = execFileSync(process.execPath, ["--test", "--test-reporter=tap", ...files], {
    cwd,
    encoding: "utf8"
  });
  expect(output).toContain("# fail 0");
  expect(output).not.toContain("# tests 0");
});
