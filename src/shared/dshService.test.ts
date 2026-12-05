import { describe, expect, it } from "vitest";
import { mergeSettings } from "./settings";
import {
  buildDshPromptRequest,
  dshHealthUrl,
  dshPromptText,
  normalizeDshEndpoint,
  parseDshSseBlock
} from "./dshService";

const payload = { action: "summarize" as const, selectedText: "第一段\n第二段", userQuestion: "还有风险吗" };

describe("DSH 服务适配", () => {
  it("规范化地址与健康检查 URL", () => {
    expect(normalizeDshEndpoint(" http://127.0.0.1:3080/yunai/// ")).toBe("http://127.0.0.1:3080/yunai");
    expect(dshHealthUrl("http://127.0.0.1:3080/yunai/")).toBe("http://127.0.0.1:3080/yunai/health");
  });

  it("按动作生成带上下文的提示词", () => {
    const text = dshPromptText(mergeSettings({ serviceMode: "dsh" }), payload);
    expect(text).toContain("信息提炼助手");
    expect(text).toContain("第一段");
    expect(text).toContain("第一段\n第二段\n\n还有风险吗");
  });

  it("自定义动作只发送追问时仍可工作", () => {
    expect(dshPromptText(mergeSettings({ serviceMode: "dsh" }), { action: "custom", selectedText: " ", userQuestion: "你好" })).toBe("你好");
  });

  it("构造请求时附加 Token、会话与工作目录", () => {
    const settings = mergeSettings({
      serviceMode: "dsh",
      dshService: { endpoint: "http://127.0.0.1:3080/yunai/", token: "secret", cwd: "/data/ws" }
    });
    const request = buildDshPromptRequest(settings, { ...payload, dshSessionId: "session-1" });
    expect(request.endpoint).toBe("http://127.0.0.1:3080/yunai/prompt");
    expect(request.headers.Authorization).toBe("Bearer secret");
    expect(request.body).toMatchObject({ sessionId: "session-1", cwd: "/data/ws", archivePrevious: true });
  });

  it("使用实际配置的六动作提示词并渲染页面变量", () => {
    const settings = mergeSettings({ serviceMode: "dsh", externalService: { prompts: { summarize: "总结 {{title}}，来源 {{domain}}，{{source}}。" } } });
    const request = buildDshPromptRequest(settings, { ...payload, promptContext: { title: "采购单", domain: "oa.example", source: "选中文字" } });
    expect(request.body.text).toContain("总结 采购单，来源 oa.example，选中文字。");
    settings.externalService.prompts.summarize = "保留金额与截止日期";
    expect(buildDshPromptRequest(settings, payload).body.text).toContain("保留金额与截止日期");
    expect(buildDshPromptRequest(settings, payload).body.text).not.toContain("采购单");
  });

  it("解析 SSE 事件块", () => {
    expect(parseDshSseBlock('event: delta\ndata: {"text":"你好"}')).toEqual({ event: "delta", data: { text: "你好" } });
    expect(parseDshSseBlock("event: done\ndata: {\"stopReason\":\"completed\"}")?.event).toBe("done");
    expect(parseDshSseBlock("data: plain text")?.data).toBe("plain text");
    expect(parseDshSseBlock(": comment")).toBeNull();
  });
});
