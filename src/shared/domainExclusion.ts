export function isDomainExcluded(hostname: string, excludedDomains: string[]): boolean {
  const normalizedHostname = hostname.trim().toLowerCase();
  if (!normalizedHostname) return false;
  return excludedDomains.some((domain) => normalizedHostname === domain || normalizedHostname.endsWith(`.${domain}`));
}

export function normalizeExcludedDomains(domains?: string[]): string[] {
  return [...new Set((Array.isArray(domains) ? domains : [])
    .filter((value): value is string => typeof value === "string")
    .map(normalizeExcludedDomain)
    .filter(Boolean))];
}

export function normalizeExcludedDomain(value: string): string {
  const raw = value.trim().toLowerCase();
  if (!raw) return "";

  try {
    if (raw.includes("://")) {
      return new URL(raw).hostname;
    }
  } catch {
    // Fall through and handle a partially entered hostname below.
  }

  return raw
    .replace(/^\*\./, "")
    .replace(/^\.+|\.+$/g, "")
    .split(/[/?#]/, 1)[0]
    .replace(/:\d+$/, "");
}

const SETTINGS_KEY = "yunaiSettings";

export async function readExcludedDomains(): Promise<string[]> {
  if (typeof chrome === "undefined" || !chrome.storage?.local) return [];
  const stored = await chrome.storage.local.get(SETTINGS_KEY).catch(() => ({})) as Record<string, unknown>;
  const settings = stored[SETTINGS_KEY] as { excludedDomains?: unknown } | undefined;
  return Array.isArray(settings?.excludedDomains)
    ? normalizeExcludedDomains(settings.excludedDomains.filter((item): item is string => typeof item === "string"))
    : [];
}
