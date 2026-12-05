import type { AIStreamRequestMessage, ExternalApiFormat, SelectionAction, YunaiSettings } from "./types";
import { renderPromptTemplate } from "./intranet/promptTemplate";
import { redactUrl } from "./intranet/logRedact";
import { stripImageData, validateImageRequest } from "./materialContext";

export type ServiceRequest = {
  endpoint: string;
  headers: Record<string, string>;
  body: unknown;
  format: "internal" | ExternalApiFormat;
};

export type ServiceStreamPayload =
  | { type: "content"; content: string }
  | { type: "final" }
  | { type: "ignore" };

export async function createServiceHttpError(response: Pick<Response, "status" | "text">): Promise<Error> {
  const hint = response.status === 401 || response.status === 403 ? "请检查服务凭据和权限。" :
    response.status === 429 ? "请求过于频繁，请稍后重试。" :
    response.status >= 500 ? "服务暂不可用，请稍后重试。" : "请检查请求内容和模型配置。";
  return new Error(`AI 服务请求失败：HTTP ${response.status}。 ${hint}`);
}

export function buildServiceRequest(settings: YunaiSettings, payload: AIStreamRequestMessage): ServiceRequest {
  validateImageRequest(settings, payload.image);
  if (settings.serviceMode === "dsh") {
    throw new Error("DSH 模式请使用 buildDshPromptRequest。");
  }
  const text = buildServiceText(payload);

  if (settings.serviceMode === "internal") {
    const prompt = getActionPrompt(settings, payload);
    return {
      endpoint: settings.internalService.serviceUrl.trim(),
      headers: { "Content-Type": "application/json" },
      format: "internal",
      body: {
        service_id: "yunai_agent_service",
        params: {
          yunai_text_input: [{ text, type: "prompt_define", prompt_define: prompt }]
        }
      }
    };
  }

  const { format, profiles } = settings.externalService;
  const profile = profiles[format];
  const prompt = getActionPrompt(settings, payload);
  const endpoint = getExternalEndpoint(format, profile.endpoint, profile.model);

  if (format === "anthropic") {
    return {
      endpoint,
      headers: {
        "Content-Type": "application/json",
        "x-api-key": profile.apiKey.trim(),
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true"
      },
      format,
      body: {
        model: profile.model.trim(),
        max_tokens: 4096,
        stream: true,
        ...(prompt ? { system: prompt } : {}),
        messages: [{ role: "user", content: text }]
      }
    };
  }

  if (format === "gemini") {
    return {
      endpoint,
      headers: {
        "Content-Type": "application/json",
        ...(profile.apiKey.trim() ? { "x-goog-api-key": profile.apiKey.trim() } : {})
      },
      format,
      body: {
        ...(prompt ? { system_instruction: { parts: [{ text: prompt }] } } : {}),
        contents: [{ role: "user", parts: [{ text }] }]
      }
    };
  }

  return {
    endpoint,
    headers: {
      "Content-Type": "application/json",
      ...(profile.apiKey.trim() ? { Authorization: `Bearer ${profile.apiKey.trim()}` } : {})
    },
    format,
    body: {
      model: profile.model.trim(),
      stream: true,
      messages: [
        ...(prompt ? [{ role: "system", content: prompt }] : []),
        { role: "user", content: payload.image ? [
          { type: "text", text },
          { type: "image_url", image_url: { url: payload.image.dataUrl } }
        ] : text }
      ]
    }
  };
}

export function getSelectedServiceEndpoint(settings: YunaiSettings): string {
  if (settings.serviceMode === "internal") {
    return settings.internalService.serviceUrl.trim();
  }
  if (settings.serviceMode === "dsh") {
    return settings.dshService.endpoint.trim().replace(/\/+$/u, "");
  }
  const { format, profiles } = settings.externalService;
  const profile = profiles[format];
  return getExternalEndpoint(format, profile.endpoint, profile.model);
}

export function getServiceReadiness(settings: YunaiSettings, desktopPaired = false): { ready: boolean; message: string } {
  if (settings.demoMode) return { ready: true, message: "" };
  if (desktopPaired) {
    if (settings.serviceMode === "dsh") {
      return { ready: false, message: "Windows 桌面配对暂不支持 DSH，请先在设置中断开配对或切换服务。" };
    }
    return { ready: true, message: "" };
  }
  if (settings.serviceMode === "internal") {
    return settings.internalService.serviceUrl.trim()
      ? { ready: true, message: "" }
      : { ready: false, message: "尚未填写企业服务地址，请先前往设置配置或开启离线示例。" };
  }
  if (settings.serviceMode === "dsh") {
    if (!settings.dshService.endpoint.trim()) {
      return { ready: false, message: "尚未填写 DSH 网关地址，请先前往设置配置。" };
    }
    if (!settings.dshService.token.trim()) {
      return { ready: false, message: "尚未填写 DSH 访问 Token，请先前往设置配置。" };
    }
    return { ready: true, message: "" };
  }
  const profile = settings.externalService.profiles[settings.externalService.format];
  if (!profile.endpoint.trim()) {
    return { ready: false, message: "尚未填写模型 API 地址，请先前往设置配置或开启离线示例。" };
  }
  if (!profile.apiKey.trim()) {
    return { ready: false, message: "尚未配置模型 API Key，首次使用请先前往设置填写，或开启离线示例体验。" };
  }
  return { ready: true, message: "" };
}

export function getSelectedServiceDisplayEndpoint(settings: YunaiSettings): string {
  return redactUrl(getSelectedServiceEndpoint(settings));
}

export function getSelectedServiceLabel(settings: YunaiSettings): string {
  if (settings.serviceMode === "internal") return "企业服务";
  if (settings.serviceMode === "dsh") {
    return "DSH Agent";
  }
  return `模型 API · ${formatLabel(settings.externalService.format)} · ${settings.externalService.profiles[settings.externalService.format].model.trim() || "未选择模型"}`;
}

export function getActionPrompt(settings: YunaiSettings, payload: AIStreamRequestMessage): string {
  const prompts = settings.serviceMode === "internal" ? settings.internalService.prompts : settings.externalService.prompts;
  return renderPromptTemplate(getPrompt(prompts, payload.action), {
    ...payload.promptContext,
    action: payload.action,
    date: Date.now()
  });
}

export function parseExternalStreamPayload(format: ExternalApiFormat, value: string): ServiceStreamPayload {
  const data = value.trim().replace(/^data:\s*/, "");
  if (!data) return { type: "ignore" };
  if (data === "[DONE]") return { type: "final" };

  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return { type: "ignore" };
  }
  const records = Array.isArray(parsed) ? parsed : [parsed];
  for (const record of records) {
    if (!isRecord(record)) continue;
    const error = readError(record);
    if (error) throw new Error(`AI 服务返回错误：${stripImageData(error)}`);

    if (format === "anthropic") {
      if (record.type === "message_stop") return { type: "final" };
      const delta = isRecord(record.delta) ? record.delta : undefined;
      const content = readString(delta?.text);
      if (content) return { type: "content", content };
      continue;
    }

    if (format === "gemini") {
      const candidates = record.candidates;
      if (Array.isArray(candidates)) {
        const candidate = candidates[0];
        if (isRecord(candidate)) {
          const content = isRecord(candidate.content) ? candidate.content : undefined;
          const parts = content?.parts;
          if (Array.isArray(parts)) {
            const text = parts.map((part) => (isRecord(part) ? readString(part.text) : "")).join("");
            if (text) return { type: "content", content: text };
          }
          if (candidate.finishReason) return { type: "final" };
        }
      }
      continue;
    }

    const choices = record.choices;
    if (Array.isArray(choices)) {
      const choice = choices[0];
      if (isRecord(choice)) {
        const delta = isRecord(choice.delta) ? choice.delta : undefined;
        const message = isRecord(choice.message) ? choice.message : undefined;
        const content = readString(delta?.content) || readString(message?.content) || readString(choice.text);
        if (content) return { type: "content", content };
        if (choice.finish_reason) return { type: "final" };
      }
    }
  }
  return { type: "ignore" };
}

export function buildServiceText(payload: AIStreamRequestMessage): string {
  const text = payload.selectedText.trim();
  const question = payload.userQuestion?.trim();
  return question ? ["原文：", text, "", "用户追问：", question].join("\n") : text;
}

function getExternalEndpoint(format: ExternalApiFormat, endpoint: string, model: string): string {
  const resolved = endpoint.trim();
  if (format !== "gemini") return resolved;
  return resolved.replace("{model}", encodeURIComponent(model.trim()));
}

function getPrompt(prompts: Record<SelectionAction, string>, action: SelectionAction): string {
  return prompts[action]?.trim() ?? "";
}

function formatLabel(format: ExternalApiFormat): string {
  return format === "anthropic" ? "Anthropic" : format === "gemini" ? "Gemini" : "OpenAI 兼容";
}

function readError(record: Record<string, unknown>): string {
  const error = record.error;
  if (typeof error === "string") return error;
  if (isRecord(error)) return readString(error.message) || readString(error.error_msg) || readString(error.code);
  return readString(record.error_message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}
