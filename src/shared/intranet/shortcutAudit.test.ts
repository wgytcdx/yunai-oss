import { describe, expect, it } from "vitest";
import { hasBlockingIssue, normalizeShortcut, validateShortcuts } from "./shortcutAudit";

describe("内网快捷键冲突校验", () => {
  it("规范化修饰键顺序与主键大小写", () => {
    expect(normalizeShortcut("shift+ctrl+k")).toBe("Ctrl+Shift+K");
    expect(normalizeShortcut("Command+j")).toBe("Command+J");
  });

  it("检测缺少修饰键的错误", () => {
    const issues = validateShortcuts([{ command: "a", label: "对话", keys: "k" }]);
    expect(issues.some((i) => i.severity === "error")).toBe(true);
  });

  it("检测重复快捷键冲突", () => {
    const issues = validateShortcuts([
      { command: "a", label: "对话", keys: "Ctrl+K" },
      { command: "b", label: "探索", keys: "Ctrl+K" }
    ]);
    expect(issues.some((i) => i.message.includes("冲突"))).toBe(true);
    expect(hasBlockingIssue(issues)).toBe(true);
  });

  it("未绑定仅警告", () => {
    const issues = validateShortcuts([{ command: "a", label: "对话", keys: "" }]);
    expect(issues[0].severity).toBe("warning");
    expect(hasBlockingIssue(issues)).toBe(false);
  });
});
