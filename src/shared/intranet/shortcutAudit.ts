// 内网功能 11：快捷键冲突校验
// Chrome 命令快捷键可能与浏览器/其他扩展冲突；这里对建议键做规范化和合法性/重复检查，
// 帮助内网用户在设置页快速发现冲突（如多个命令占用 Ctrl+K）。
export interface ShortcutBinding {
  command: string;
  label: string;
  keys: string;
}

export interface ShortcutIssue {
  command: string;
  severity: "error" | "warning";
  message: string;
}

const MODIFIERS = new Set(["ctrl", "alt", "shift", "command", "macctrl", "meta"]);
const isModifier = (part: string) => MODIFIERS.has(part.toLowerCase());

export function normalizeShortcut(keys: string): string {
  const parts = keys
    .split("+")
    .map((part) => part.trim())
    .filter(Boolean);
  if (!parts.length) return "";
  const mods = parts.filter(isModifier).map(canonicalModifier);
  const main = parts.filter((part) => !isModifier(part));
  const sortedMods = [...new Set(mods)].sort();
  return [...sortedMods, ...main.map((m) => m.toUpperCase())].join("+");
}

export function validateShortcuts(bindings: ShortcutBinding[]): ShortcutIssue[] {
  const issues: ShortcutIssue[] = [];
  const seen = new Map<string, string>();

  for (const binding of bindings) {
    const normalized = normalizeShortcut(binding.keys);
    if (!normalized) {
      issues.push({ command: binding.command, severity: "warning", message: `“${binding.label}”未绑定快捷键。` });
      continue;
    }
    const parts = normalized.split("+");
    const hasModifier = parts.some(isModifier);
    if (!hasModifier) {
      issues.push({ command: binding.command, severity: "error", message: `“${binding.label}”缺少修饰键，可能与输入冲突。` });
    }
    if (seen.has(normalized)) {
      issues.push({
        command: binding.command,
        severity: "error",
        message: `“${binding.label}”与“${seen.get(normalized)}”快捷键冲突（${normalized}）。`
      });
    } else {
      seen.set(normalized, binding.label);
    }
  }
  return issues;
}

export function hasBlockingIssue(issues: ShortcutIssue[]): boolean {
  return issues.some((issue) => issue.severity === "error");
}

function canonicalModifier(mod: string): string {
  const lower = mod.toLowerCase();
  if (lower === "command" || lower === "meta") return "Command";
  if (lower === "macctrl") return "MacCtrl";
  if (lower === "ctrl") return "Ctrl";
  if (lower === "alt") return "Alt";
  if (lower === "shift") return "Shift";
  return mod;
}
