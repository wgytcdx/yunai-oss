import { describe, expect, it } from "vitest";
import { buildIntranetDiagnostics, countAbnormal } from "./diagnosticsPlus";

describe("内网诊断报告增强", () => {
  it("内网服务模式与地址校验", () => {
    const items = buildIntranetDiagnostics({
      serviceMode: "internal",
      serviceUrl: "https://ai.example.test/stream",
      hasApiKey: false,
      excludedDomainCount: 2
    });
    const urlItem = items.find((i) => i.key === "service-url");
    expect(urlItem?.status).toBe("success");
    expect(items.some((i) => i.key === "api-key")).toBe(false);
  });

  it("模型 API 缺凭据时提示核对接口要求", () => {
    const items = buildIntranetDiagnostics({
      serviceMode: "external",
      serviceUrl: "https://api.example.com/v1",
      hasApiKey: false,
      excludedDomainCount: 0
    });
    expect(items.find((i) => i.key === "api-key")?.status).toBe("warning");
  });

  it("存储超限给警告，权限缺失列出", () => {
    const items = buildIntranetDiagnostics({
      serviceMode: "internal",
      serviceUrl: "http://x/stream",
      hasApiKey: false,
      excludedDomainCount: 0,
      storageBytes: 45 * 1024 * 1024,
      requiredPermissions: ["storage", "history"],
      grantedPermissions: ["storage"]
    });
    expect(items.find((i) => i.key === "storage-usage")?.status).toBe("warning");
    expect(items.find((i) => i.key === "permissions")?.value).toContain("history");
    expect(countAbnormal(items)).toBeGreaterThan(0);
  });

  it("DSH 配置检查不混同网络可达性或模型调用成功", () => {
    const items = buildIntranetDiagnostics({ serviceMode: "dsh", serviceUrl: "http://127.0.0.1:3456/yunai", hasApiKey: false, excludedDomainCount: 0 });
    expect(items.find(item => item.key === "service-mode")?.value).toBe("DSH Agent");
    expect(items.find(item => item.key === "service-mode")?.description).toContain("不发起网络请求");
    expect(items.find(item => item.key === "api-key")?.label).toBe("DSH Token");
  });

  it("非法地址标记错误", () => {
    const items = buildIntranetDiagnostics({ serviceMode: "internal", serviceUrl: "not a url", hasApiKey: false, excludedDomainCount: 0 });
    expect(items.find((i) => i.key === "service-url")?.status).toBe("error");
  });
});
