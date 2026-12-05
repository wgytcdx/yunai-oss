import { describe, expect, it } from "vitest";
import { normalizeHostname, resolveSitePreference, upsertSitePreference } from "./siteActionPrefs";

describe("内网站点级动作偏好", () => {
  it("规范化域名（去协议、端口、路径）", () => {
    expect(normalizeHostname("https://OA.Example.com:8443/path?x=1")).toBe("oa.example.com");
  });

  it("按域名匹配默认动作，支持子域", () => {
    const prefs = [
      { hostname: "oa.example.com", defaultAction: "summarize" as const },
      { hostname: "example.com", defaultAction: "explain" as const }
    ];
    expect(resolveSitePreference(prefs, "a.oa.example.com")?.defaultAction).toBe("summarize");
    expect(resolveSitePreference(prefs, "git.example.com")?.defaultAction).toBe("explain");
    expect(resolveSitePreference(prefs, "other.test")).toBeNull();
  });

  it("新增偏好并覆盖同域旧值", () => {
    const prefs = upsertSitePreference([{ hostname: "oa.example.com", defaultAction: "summarize" }], {
      hostname: "https://oa.example.com/x",
      defaultAction: "translate"
    });
    expect(prefs).toHaveLength(1);
    expect(prefs[0].defaultAction).toBe("translate");
  });

  it("非法动作与空域名被拒绝", () => {
    expect(() => upsertSitePreference([], { hostname: "a.com", defaultAction: "bad" as never })).toThrow();
    expect(() => upsertSitePreference([], { hostname: "  ", defaultAction: "custom" })).toThrow();
  });
});
