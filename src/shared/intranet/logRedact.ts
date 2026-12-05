// 内网功能 18：请求日志脱敏增强
// 内网日志可能在排查故障时被导出分享；对 URL 查询串、Authorization、疑似密钥做脱敏。
// 复用 incident.cleanUrl 的思路，但对键值对做更细的保留。
const SENSITIVE_KEY = /(token|secret|password|passwd|api[_-]?key|authorization|cookie|session|sign|signature|ticket|^key$)/iu;

export function redactUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol)) return "";
    parsed.username = "";
    parsed.password = "";
    parsed.hash = "";
    for (const key of [...parsed.searchParams.keys()]) {
      if (SENSITIVE_KEY.test(key)) parsed.searchParams.set(key, "***");
    }
    return parsed.toString();
  } catch {
    return "";
  }
}

export function redactHeaderValue(name: string, value: string): string {
  if (SENSITIVE_KEY.test(name)) return "[已隐藏]";
  if (/^Bearer\s+/i.test(value)) return "Bearer [已隐藏]";
  return value;
}

export function redactLogText(text: string): string {
  return text
    .replace(/((?:password|passwd|token|secret|api[_-]?key|authorization|cookie|sign)\s*["']?\s*[:=]\s*)["']?(?:Bearer\s+)?[^\s"',;]+/giu, "$1[已隐藏]")
    .replace(/Bearer\s+[A-Za-z0-9._~+\/-]+/gi, "Bearer [已隐藏]")
    .replace(/https?:\/\/[^\s<>"]+/g, (match) => redactUrl(match) || match)
    .slice(0, 4000);
}

export function redactHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(headers)) {
    out[name] = redactHeaderValue(name, value);
  }
  return out;
}
