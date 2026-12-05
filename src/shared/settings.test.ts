import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_DSH_SERVICE, DEFAULT_INTERNAL_SERVICE, DEFAULT_PROMPTS, getSettings, isDomainExcluded, mergeSettings, saveSettings } from "./settings";

afterEach(() => vi.unstubAllGlobals());

describe("settings prompts", () => {
  it("keeps setup progress and validates imported site defaults", () => {
    const settings = mergeSettings({
      onboarding: { completed: ["configure-service", "unknown"], dismissed: true, version: 1 },
      siteActionPreferences: [
        { hostname: "https://OA.Example.com/path", defaultAction: "summarize" },
        { hostname: "bad host", defaultAction: "explain" }
      ]
    });
    expect(settings.onboarding.completed).toEqual(["configure-service"]);
    expect(settings.onboarding.dismissed).toBe(true);
    expect(settings.siteActionPreferences).toEqual([{ hostname: "oa.example.com", defaultAction: "summarize" }]);
    expect(mergeSettings().onboarding.completed).toEqual([]);
    expect(mergeSettings().siteActionPreferences).toEqual([]);
  });
  it("keeps the custom action prompt and internal serviceUrl empty by default while stripping legacy analytics", () => {
    expect(mergeSettings().serviceMode).toBe("external");
    expect(DEFAULT_INTERNAL_SERVICE.serviceUrl).toBe("");
    expect(mergeSettings().internalService.serviceUrl).toBe("");
    expect(DEFAULT_PROMPTS.custom).toBe("");
    expect(mergeSettings().internalService.prompts.custom).toBe("");
    expect(mergeSettings().externalService.prompts.custom).toBe("");
    const withLegacy = mergeSettings({ analytics: { enabled: true, appKey: "legacy" } } as Parameters<typeof mergeSettings>[0]);
    expect("analytics" in withLegacy).toBe(false);
  });

  it("adds the custom prompt to settings saved before the action existed", () => {
    const settings = mergeSettings({
      serviceUrl: "http://legacy.example/stream",
      prompts: {
        explain: "旧版自定义解释提示词",
        summarize: DEFAULT_PROMPTS.summarize,
        translate: DEFAULT_PROMPTS.translate,
        expand: DEFAULT_PROMPTS.expand,
        condense: DEFAULT_PROMPTS.condense
      } as unknown as typeof DEFAULT_PROMPTS
    } as unknown as Parameters<typeof mergeSettings>[0]);

    expect(settings.serviceMode).toBe("internal");
    expect(settings.internalService.serviceUrl).toBe("http://legacy.example/stream");
    expect(settings.internalService.prompts.explain).toBe("旧版自定义解释提示词");
    expect(settings.internalService.prompts.custom).toBe("");
  });

  it("keeps internal and external prompts separate", () => {
    const settings = mergeSettings({
      internalService: { prompts: { explain: "内网提示词" } },
      externalService: { prompts: { explain: "外网提示词" } }
    });

    expect(settings.internalService.prompts.explain).toBe("内网提示词");
    expect(settings.externalService.prompts.explain).toBe("外网提示词");
  });

  it("merges DSH gateway settings and keeps the mode", () => {
    const settings = mergeSettings({
      serviceMode: "dsh",
      dshService: { endpoint: "http://dsh.intranet:3080/yunai/", token: "secret", cwd: "/data/ws" }
    });
    expect(settings.serviceMode).toBe("dsh");
    expect(settings.dshService.endpoint).toBe("http://dsh.intranet:3080/yunai/");
    expect(settings.dshService.token).toBe("secret");
    expect(settings.dshService.cwd).toBe("/data/ws");
  });

  it("fills DSH defaults for older settings", () => {
    const settings = mergeSettings({ serviceMode: "external" });
    expect(settings.dshService).toEqual(DEFAULT_DSH_SERVICE);
    expect(settings.dshService.archivePrevious).toBe(true);
  });

  it("can disable DSH auto archive", () => {
    const settings = mergeSettings({ serviceMode: "dsh", dshService: { archivePrevious: false } });
    expect(settings.dshService.archivePrevious).toBe(false);
  });

  it("normalizes common site exclusion entries", () => {
    const settings = mergeSettings({
      excludedDomains: ["https://Admin.Example.com/path", "*.blocked.example.com", "service.example.com:8443"]
    });

    expect(isDomainExcluded("admin.example.com", settings.excludedDomains)).toBe(true);
    expect(isDomainExcluded("child.blocked.example.com", settings.excludedDomains)).toBe(true);
    expect(isDomainExcluded("service.example.com", settings.excludedDomains)).toBe(true);
  });

  it("ignores malformed site exclusion entries", () => {
    const settings = mergeSettings({ excludedDomains: ["valid.example", 42, null] as unknown as string[] });
    expect(settings.excludedDomains).toEqual(["valid.example"]);
  });

  it("upgrades the previous built-in prompt without overwriting a custom prompt", () => {
    const oldExplain = [
      "你是一个专业、严谨的内容解释助手。请对用户提供的文本进行清晰解释，帮助用户快速理解含义、背景和关键概念。",
      "输出要求：先给出一句话解释，再提炼关键点，最后补充可能的上下文、使用场景或注意事项。避免编造不存在的信息。"
    ].join("\n");
    const settings = mergeSettings({
      internalService: { prompts: { explain: oldExplain, summarize: "我的总结提示词" } }
    });

    expect(settings.internalService.prompts.explain).toBe(DEFAULT_PROMPTS.explain);
    expect(settings.internalService.prompts.summarize).toBe("我的总结提示词");
  });

  it("scrubs API keys and tokens from chrome.storage.local while restoring them in extension pages", async () => {
    const localData: Record<string, unknown> = {};
    vi.stubGlobal("location", { protocol: "chrome-extension:" });
    vi.stubGlobal("chrome", {
      runtime: { id: "test-ext" },
      storage: {
        local: {
          get: async (key: string) => ({ [key]: localData[key] }),
          set: async (patch: Record<string, unknown>) => { Object.assign(localData, patch); }
        }
      }
    });

    const base = mergeSettings();
    base.externalService.profiles.openai.apiKey = "sk-live-secret";
    base.dshService.token = "dsh-secret-token";
    await saveSettings(base);

    const rawStored = JSON.stringify(localData.yunaiSettings);
    expect(rawStored).not.toContain("sk-live-secret");
    expect(rawStored).not.toContain("dsh-secret-token");

    const loaded = await getSettings();
    expect(loaded.externalService.profiles.openai.apiKey).toBe("sk-live-secret");
    expect(loaded.dshService.token).toBe("dsh-secret-token");
  });
});
