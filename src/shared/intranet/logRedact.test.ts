import { describe, expect, it } from "vitest";
import { redactHeaders, redactLogText, redactUrl } from "./logRedact";

describe("内网请求日志脱敏", () => {
  it("对 URL 中敏感查询参数脱敏并去账号", () => {
    const out = redactUrl("http://u:p@oa.intranet/api?token=abc&name=采购&sign=xyz#frag");
    expect(out).not.toContain("token=abc");
    expect(out).toContain("token=***");
    expect(out).toContain("name=");
    expect(out).not.toContain("u:p");
    expect(out).not.toContain("#frag");
  });

  it("非 http(s) 链接返回空", () => {
    expect(redactUrl("ftp://x/y")).toBe("");
    expect(redactUrl("不是链接")).toBe("");
  });

  it("对敏感头脱敏", () => {
    const headers = redactHeaders({ Authorization: "Bearer abc.def", "X-Token": "t0ken", "X-Trace": "keep" });
    expect(headers.Authorization).toBe("[已隐藏]");
    expect(headers["X-Token"]).toBe("[已隐藏]");
    expect(headers["X-Trace"]).toBe("keep");
  });

  it("文本脱敏 Bearer、密钥键值与 URL", () => {
    const text = "请求 Authorization: Bearer sk-123\napi_key=secretvalue 访问 http://x/y?token=zzz";
    const out = redactLogText(text);
    expect(out).not.toContain("sk-123");
    expect(out).not.toContain("secretvalue");
    expect(out).not.toContain("token=zzz");
    expect(out).toContain("Authorization: [已隐藏]\n");
    expect(out).not.toContain("[已隐藏] [已隐藏]");
  });
});
