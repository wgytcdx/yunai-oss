import { describe, expect, it } from "vitest";
import { buildServiceRequest, createServiceHttpError, getSelectedServiceDisplayEndpoint, getServiceReadiness, parseExternalStreamPayload } from "./aiService";
import { mergeSettings } from "./settings";

const payload = { action: "explain" as const, selectedText: "需要处理的正文" };

describe("external AI service adapters", () => {
  it("HTTP 错误显示状态与处理建议，不回显服务端正文", async () => {
    const error = await createServiceHttpError(new Response("private stack trace", { status: 422 }));
    expect(error.message).toContain("HTTP 422");
    expect(error.message).not.toContain("private");
    expect((await createServiceHttpError(new Response("details", { status: 503 }))).message).toContain("请稍后重试");
  });

  it("redacts image echoes from each external protocol's error event", () => {
    for (const format of ["openai", "anthropic", "gemini"] as const) {
      const data = JSON.stringify({ error: { message: "invalid image: data:image/png;base64,iVBORw0KGgo=，请换图。" } });
      expect(() => parseExternalStreamPayload(format, data))
        .toThrow("AI 服务返回错误：invalid image: [图片数据已省略]，请换图。");
    }
  });

  it("renders prompt metadata for every direct API protocol and the enterprise service", () => {
    for (const mode of ["internal", "external"] as const) {
      for (const format of ["openai", "anthropic", "gemini"] as const) {
        const settings = mergeSettings({ serviceMode: mode,
          internalService: { prompts: { explain: "解释 {{title}} {{domain}} {{source}} {{action}}" } },
          externalService: { format, prompts: { explain: "解释 {{title}} {{domain}} {{source}} {{action}}" } }
        });
        const request = buildServiceRequest(settings, { ...payload, promptContext: { title: "制度", domain: "oa.example", source: "选区" } });
        expect(JSON.stringify(request.body)).toContain("解释 制度 oa.example 选区 explain");
        expect(JSON.stringify(request.body)).not.toContain("{{title}}");
      }
    }
  });
  it("uses the empty custom prompt for a fresh conversation", () => {
    const settings = mergeSettings();
    expect(settings.serviceMode).toBe("external");
    const freshConversation = buildServiceRequest(settings, {
      action: "custom",
      selectedText: "你好，请介绍一下自己"
    });
    const body = JSON.stringify(freshConversation.body);

    expect(body).toContain("你好，请介绍一下自己");
    expect(body).not.toContain("prompt_define");
    expect(body).not.toContain(settings.internalService.prompts.explain);
  });

  it("keeps internal and external request inputs isolated", () => {
    const settings = mergeSettings({
      internalService: { prompts: { explain: "仅内网使用" } },
      externalService: {
        format: "openai",
        prompts: { explain: "仅外网使用" },
        profiles: { openai: { endpoint: "https://example.com/chat", apiKey: "secret", model: "test-model" } }
      }
    });

    const internal = buildServiceRequest(settings, payload);
    expect(JSON.stringify(internal.body)).toContain("仅内网使用");
    expect(JSON.stringify(internal.body)).not.toContain("仅外网使用");

    settings.serviceMode = "external";
    const external = buildServiceRequest(settings, payload);
    expect(JSON.stringify(external.body)).toContain("仅外网使用");
    expect(JSON.stringify(external.body)).not.toContain("仅内网使用");
    expect(external.headers.Authorization).toBe("Bearer secret");
  });

  it("builds Gemini URL with model and passes key via x-goog-api-key header out of URL and body", () => {
    const settings = mergeSettings({
      serviceMode: "external",
      externalService: {
        format: "gemini",
        profiles: { gemini: { apiKey: "gemini-secret", model: "gemini-test" } }
      }
    });
    const request = buildServiceRequest(settings, payload);
    expect(request.endpoint).toContain("gemini-test");
    expect(request.endpoint).not.toContain("gemini-secret");
    expect(request.headers["x-goog-api-key"]).toBe("gemini-secret");
    expect(JSON.stringify(request.body)).not.toContain("gemini-secret");
    expect(getSelectedServiceDisplayEndpoint(settings)).toContain("gemini-test");
    expect(getSelectedServiceDisplayEndpoint(settings)).not.toContain("gemini-secret");
  });

  it("evaluates cold-start service readiness across external, internal and DSH modes", () => {
    const unconfigured = mergeSettings();
    expect(getServiceReadiness(unconfigured, false)).toMatchObject({ ready: false });
    expect(getServiceReadiness(unconfigured, true)).toMatchObject({ ready: true });

    const readyExternal = mergeSettings({
      serviceMode: "external",
      externalService: { format: "openai", profiles: { openai: { apiKey: "sk-test", model: "gpt-4o", endpoint: "https://api.openai.com/v1/chat/completions" } } }
    });
    expect(getServiceReadiness(readyExternal)).toMatchObject({ ready: true });

    const unconfiguredDsh = mergeSettings({ serviceMode: "dsh", dshService: { endpoint: "", token: "" } });
    expect(getServiceReadiness(unconfiguredDsh, false)).toMatchObject({ ready: false });
    expect(getServiceReadiness(unconfiguredDsh, true)).toMatchObject({ ready: false });
  });

  it("parses OpenAI, Anthropic and Gemini stream outputs independently", () => {
    expect(parseExternalStreamPayload("openai", 'data: {"choices":[{"delta":{"content":"OpenAI"}}]}')).toEqual({
      type: "content",
      content: "OpenAI"
    });
    expect(parseExternalStreamPayload("anthropic", '{"type":"content_block_delta","delta":{"text":" Claude"}}')).toEqual({
      type: "content",
      content: " Claude"
    });
    expect(parseExternalStreamPayload("gemini", '{"candidates":[{"content":{"parts":[{"text":"Gemini"}]}}]}')).toEqual({
      type: "content",
      content: "Gemini"
    });
  });
});
