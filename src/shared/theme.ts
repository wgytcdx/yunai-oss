import type { AppearanceConfig, ThemeMode, ThemeStyle } from "./types";

export const APPEARANCE_CACHE_KEY = "yunai:appearance";
const SETTINGS_KEY = "yunaiSettings";

export const DEFAULT_APPEARANCE: AppearanceConfig = {
  style: "antigravity",
  mode: "system"
};

export interface ThemeStyleOption {
  id: ThemeStyle;
  label: string;
  subtitle: string;
  swatches: [string, string, string];
}

export const THEME_STYLE_OPTIONS: readonly ThemeStyleOption[] = [
  {
    id: "antigravity",
    label: "Antigravity",
    subtitle: "深空星云 · 双色渐变（默认）",
    swatches: ["#090e1c", "#5b8cff", "#a06bff"]
  },
  {
    id: "codex",
    label: "Codex",
    subtitle: "极简碳黑 · 翡翠信号",
    swatches: ["#0a0a0b", "#ededef", "#3ddc97"]
  },
  {
    id: "claude",
    label: "Claude",
    subtitle: "暖调羊皮 · 陶土人文",
    swatches: ["#191613", "#ece4d9", "#d97757"]
  }
];

export const THEME_MODE_OPTIONS: ReadonlyArray<{ id: ThemeMode; label: string }> = [
  { id: "light", label: "浅色" },
  { id: "dark", label: "深色" },
  { id: "system", label: "根据系统主题" }
];

export function normalizeThemeStyle(value: unknown): ThemeStyle {
  return value === "codex" || value === "claude" || value === "antigravity" ? value : "antigravity";
}

export function normalizeThemeMode(value: unknown): ThemeMode {
  return value === "dark" || value === "light" || value === "system" ? value : "system";
}

export function normalizeAppearance(value?: Partial<AppearanceConfig> | null): AppearanceConfig {
  return {
    style: normalizeThemeStyle(value?.style),
    mode: normalizeThemeMode(value?.mode)
  };
}

export function resolveEffectiveMode(mode: ThemeMode): "dark" | "light" {
  if (mode === "dark" || mode === "light") return mode;
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "light";
}

export function cacheAppearanceLocally(appearance: AppearanceConfig): void {
  try {
    if (typeof localStorage !== "undefined" && typeof location !== "undefined" && location.protocol === "chrome-extension:") {
      localStorage.setItem(APPEARANCE_CACHE_KEY, JSON.stringify(normalizeAppearance(appearance)));
    }
  } catch {
    // Ignore storage quota or sandbox restrictions.
  }
}

function readCachedAppearance(): AppearanceConfig {
  try {
    if (typeof localStorage !== "undefined" && typeof location !== "undefined" && location.protocol === "chrome-extension:") {
      const raw = localStorage.getItem(APPEARANCE_CACHE_KEY);
      if (raw) return normalizeAppearance(JSON.parse(raw) as Partial<AppearanceConfig>);
    }
  } catch {
    // Fall back to default appearance.
  }
  return { ...DEFAULT_APPEARANCE };
}

export function applyThemeToElement(element: HTMLElement, appearance?: Partial<AppearanceConfig> | null): AppearanceConfig {
  const normalized = normalizeAppearance(appearance);
  const effectiveMode = resolveEffectiveMode(normalized.mode);
  element.dataset.style = normalized.style;
  element.dataset.mode = effectiveMode;
  return normalized;
}

export async function readAppearanceFromStorage(): Promise<AppearanceConfig> {
  if (typeof chrome === "undefined" || !chrome.storage?.local?.get) {
    return readCachedAppearance();
  }
  const stored = await chrome.storage.local.get(SETTINGS_KEY).catch(() => ({})) as Record<string, unknown>;
  const settings = stored[SETTINGS_KEY] as { appearance?: Partial<AppearanceConfig> } | undefined;
  const normalized = normalizeAppearance(settings?.appearance);
  cacheAppearanceLocally(normalized);
  return normalized;
}

export async function updateAppearanceInStorage(patch: Partial<AppearanceConfig>): Promise<AppearanceConfig> {
  const current = await readAppearanceFromStorage();
  const next = normalizeAppearance({ ...current, ...patch });
  cacheAppearanceLocally(next);
  if (typeof document !== "undefined" && document.documentElement && typeof location !== "undefined" && location.protocol === "chrome-extension:") {
    applyThemeToElement(document.documentElement, next);
  }
  if (typeof chrome !== "undefined" && chrome.storage?.local?.get && chrome.storage?.local?.set) {
    const stored = await chrome.storage.local.get(SETTINGS_KEY).catch(() => ({})) as Record<string, unknown>;
    const rawSettings = (stored[SETTINGS_KEY] && typeof stored[SETTINGS_KEY] === "object" ? stored[SETTINGS_KEY] : {}) as Record<string, unknown>;
    await chrome.storage.local.set({
      [SETTINGS_KEY]: {
        ...rawSettings,
        appearance: next
      }
    });
  }
  return next;
}

export function bindElementTheme(target: HTMLElement, isExtensionPage = false): () => void {
  let current = isExtensionPage ? readCachedAppearance() : { ...DEFAULT_APPEARANCE };
  applyThemeToElement(target, current);

  void readAppearanceFromStorage().then((stored) => {
    current = stored;
    applyThemeToElement(target, current);
  });

  const media = typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null;
  const onMediaChange = () => {
    if (current.mode === "system") {
      applyThemeToElement(target, current);
    }
  };
  media?.addEventListener?.("change", onMediaChange);

  const onStorageChanged = (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => {
    if (areaName !== "local" || !changes[SETTINGS_KEY]) return;
    const raw = (changes[SETTINGS_KEY].newValue as { appearance?: Partial<AppearanceConfig> } | undefined)?.appearance;
    current = normalizeAppearance(raw);
    if (isExtensionPage) cacheAppearanceLocally(current);
    applyThemeToElement(target, current);
  };
  if (typeof chrome !== "undefined") {
    chrome.storage?.onChanged?.addListener?.(onStorageChanged);
  }

  return () => {
    media?.removeEventListener?.("change", onMediaChange);
    if (typeof chrome !== "undefined") {
      chrome.storage?.onChanged?.removeListener?.(onStorageChanged);
    }
  };
}

export function installDocumentTheme(): () => void {
  if (typeof document === "undefined" || !document.documentElement) return () => undefined;
  return bindElementTheme(document.documentElement, true);
}

export function installShadowHostTheme(host: HTMLElement): () => void {
  return bindElementTheme(host, false);
}
