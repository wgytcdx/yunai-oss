import type { AIStreamRequestMessage, YunaiSettings } from "./types";
import { getActionPrompt } from "./aiService";

export interface DshPromptRequest {
  endpoint: string;
  headers: Record<string, string>;
  body: {
    text: string;
    sessionId?: string;
    cwd?: string;
    archivePrevious?: boolean;
  };
}

export interface DshSseEvent {
  event: string;
  data: unknown;
}

export function normalizeDshEndpoint(endpoint: string): string {
  return endpoint.trim().replace(/\/+$/u, "");
}

export function dshHealthUrl(endpoint: string): string {
  return `${normalizeDshEndpoint(endpoint)}/health`;
}

export function dshPromptText(settings: YunaiSettings, payload: AIStreamRequestMessage): string {
  const material = payload.selectedText.trim(), question = payload.userQuestion?.trim();
  if (payload.dshSessionId && payload.action === "custom") return question || material;
  const text = material && question ? `材料：\n${material}\n\n${question}` : question || material;
  return [getActionPrompt(settings, payload), text].filter(Boolean).join("\n\n");
}

export function buildDshPromptRequest(settings: YunaiSettings, payload: AIStreamRequestMessage): DshPromptRequest {
  const endpoint = `${normalizeDshEndpoint(settings.dshService.endpoint)}/prompt`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const token = settings.dshService.token.trim();
  if (token) headers.Authorization = `Bearer ${token}`;
  return {
    endpoint,
    headers,
    body: {
      text: dshPromptText(settings, payload),
      ...(payload.dshSessionId ? { sessionId: payload.dshSessionId } : {}),
      ...(settings.dshService.cwd.trim() ? { cwd: settings.dshService.cwd.trim() } : {}),
      archivePrevious: settings.dshService.archivePrevious
    }
  };
}

export function parseDshSseBlock(block: string): DshSseEvent | null {
  const lines = block.replace(/\r\n/g, "\n").split("\n");
  let event = "message";
  const dataLines: string[] = [];
  for (const line of lines) {
    if (!line || line.startsWith(":")) continue;
    if (line.startsWith("event:")) {
      event = line.slice(6).trim() || "message";
      continue;
    }
    if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).replace(/^ /u, ""));
    }
  }
  if (!dataLines.length) return null;
  const raw = dataLines.join("\n");
  try {
    return { event, data: JSON.parse(raw) as unknown };
  } catch {
    return { event, data: raw };
  }
}
