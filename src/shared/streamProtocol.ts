import { stripImageData } from "./materialContext";

export type YunaiStreamPayload =
  | { type: "content"; content: string }
  | { type: "thinkingDone" }
  | { type: "final" }
  | { type: "ignore" };

export function parseYunaiProtocolPayload(value: string): YunaiStreamPayload {
  const raw = value.trim().replace(/^data:\s*/, "");
  if (!raw || raw === "[DONE]") {
    return { type: "ignore" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { type: "ignore" };
  }
  if (!isRecord(parsed)) {
    return { type: "ignore" };
  }

  const error = readError(parsed);
  if (error) {
    throw new Error(`AI 服务返回错误：${stripImageData(error)}`);
  }
  if ("result" in parsed && !("process" in parsed)) {
    return { type: "final" };
  }

  return normalizeContent(extractStreamContent(parsed));
}

function extractStreamContent(value: unknown): string {
  if (typeof value === "string") {
    const parsed = parseJsonString(value);
    return parsed === null ? value : extractStreamContent(parsed) || value;
  }

  if (!value || typeof value !== "object") {
    return "";
  }

  const record = value as Record<string, unknown>;
  const yunaiContent = extractYunaiServiceContent(record);
  if (yunaiContent) {
    return yunaiContent;
  }

  const choices = record.choices;

  if (Array.isArray(choices)) {
    const first = choices[0] as Record<string, unknown> | undefined;
    const delta = first?.delta as Record<string, unknown> | undefined;
    const message = first?.message as Record<string, unknown> | undefined;
    return (
      readString(delta?.content) ||
      readString(message?.content) ||
      readString(first?.text) ||
      readString(first?.content)
    );
  }

  return (
    readString(record.content) ||
    readString(record.text) ||
    readString(record.delta) ||
    readString(record.message) ||
    readString(record.answer) ||
    extractStreamContent(record.data) ||
    extractStreamContent(record.result)
  );
}

function extractYunaiServiceContent(record: Record<string, unknown>): string {
  const processContent = extractYunaiProcessContent(record.process);
  if (processContent) {
    return processContent;
  }

  const directChunk = readString(record.chunk);
  if (directChunk) {
    return directChunk;
  }

  const directModelResult = readString(record.model_res);
  if (directModelResult) {
    return directModelResult;
  }

  const output = record.output;
  if (typeof output === "string") {
    const parsedOutput = parseJsonString(output);
    return parsedOutput === null ? output : extractStreamContent(parsedOutput);
  }

  if (output && typeof output === "object") {
    const outputRecord = output as Record<string, unknown>;
    return readString(outputRecord.model_res) || extractStreamContent(outputRecord);
  }

  return "";
}

function extractYunaiProcessContent(value: unknown): string {
  if (typeof value === "string") {
    const parsed = parseJsonString(value);
    return parsed === null ? value : extractYunaiProcessContent(parsed);
  }

  if (!value || typeof value !== "object") {
    return "";
  }

  const record = value as Record<string, unknown>;
  const data = record.data;

  if (typeof data === "string") {
    const parsedData = parseJsonString(data);
    return parsedData === null ? data : extractYunaiProcessContent({ data: parsedData });
  }

  if (data && typeof data === "object") {
    const dataRecord = data as Record<string, unknown>;
    return (
      readString(dataRecord.chunk) ||
      readString(dataRecord.title) ||
      readString(dataRecord.content) ||
      readString(dataRecord.text) ||
      readString(dataRecord.model_res)
    );
  }

  return readString(record.chunk) || readString(record.title) || readString(record.content) || readString(record.text);
}

function parseJsonString(value: string): unknown | null {
  const trimmed = value.trim();
  if (!trimmed || (!trimmed.startsWith("{") && !trimmed.startsWith("["))) {
    return null;
  }

  try {
    return JSON.parse(trimmed);
  } catch {
    return null;
  }
}

function normalizeContent(content: string): YunaiStreamPayload {
  const normalized = content.trim();
  if (!normalized) return { type: "ignore" };
  if (normalized === "生成答案" || normalized.startsWith("已完成思考")) {
    return { type: "thinkingDone" };
  }
  return { type: "content", content };
}

function readError(record: Record<string, unknown>): string {
  const error = record.error;
  if (typeof error === "string") return error;
  if (isRecord(error)) return readString(error.error_msg) || readString(error.message) || readString(error.code);
  return readString(record.error_msg);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function readString(value: unknown): string {
  return typeof value === "string" ? value : "";
}
