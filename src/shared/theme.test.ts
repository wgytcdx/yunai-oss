// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyThemeToElement,
  DEFAULT_APPEARANCE,
  installDocumentTheme,
  normalizeAppearance,
  THEME_MODE_OPTIONS,
  THEME_STYLE_OPTIONS,
  updateAppearanceInStorage
} from "./theme";
import { mergeSettings } from "./settings";

afterEach(() => {
  delete document.documentElement.dataset.style;
  delete document.documentElement.dataset.mode;
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("three-style theme system (antigravity / codex / claude)", () => {
  it("defaults to antigravity style and system mode across settings and theme options", () => {
    expect(DEFAULT_APPEARANCE).toEqual({ style: "antigravity", mode: "system" });
    expect(mergeSettings().appearance).toEqual({ style: "antigravity", mode: "system" });
    expect(THEME_STYLE_OPTIONS.map((item) => item.id)).toEqual(["antigravity", "codex", "claude"]);
    expect(THEME_MODE_OPTIONS).toEqual([
      { id: "light", label: "浅色" },
      { id: "dark", label: "深色" },
      { id: "system", label: "根据系统主题" }
    ]);
    expect(normalizeAppearance({ style: "unknown" as never, mode: "invalid" as never })).toEqual({
      style: "antigravity",
      mode: "system"
    });
  });

  it("applies codex, claude, and antigravity templates with dark/light/system resolution", () => {
    vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
      matches: query.includes("dark"),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn()
    }));

    const target = document.createElement("div");
    applyThemeToElement(target, { style: "antigravity", mode: "system" });
    expect(target.dataset.style).toBe("antigravity");
    expect(target.dataset.mode).toBe("dark");

    applyThemeToElement(target, { style: "codex", mode: "dark" });
    expect(target.dataset.style).toBe("codex");
    expect(target.dataset.mode).toBe("dark");

    applyThemeToElement(target, { style: "claude", mode: "light" });
    expect(target.dataset.style).toBe("claude");
    expect(target.dataset.mode).toBe("light");
  });

  it("persists theme switches in chrome.storage.local and syncs live via storage events", async () => {
    const stored: Record<string, unknown> = {};
    let storageListener: ((changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void) | undefined;
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: async (key: string) => ({ [key]: stored[key] }),
          set: async (patch: Record<string, unknown>) => { Object.assign(stored, patch); }
        },
        onChanged: {
          addListener: (fn: typeof storageListener) => { storageListener = fn; },
          removeListener: vi.fn()
        }
      }
    });

    const cleanup = installDocumentTheme();
    await Promise.resolve();
    expect(document.documentElement.dataset.style).toBe("antigravity");

    await updateAppearanceInStorage({ style: "claude", mode: "dark" });
    expect((stored.yunaiSettings as { appearance: unknown }).appearance).toEqual({ style: "claude", mode: "dark" });

    storageListener?.(
      { yunaiSettings: { newValue: { appearance: { style: "codex", mode: "dark" } } } },
      "local"
    );
    expect(document.documentElement.dataset.style).toBe("codex");
    expect(document.documentElement.dataset.mode).toBe("dark");
    cleanup();
  });
});
