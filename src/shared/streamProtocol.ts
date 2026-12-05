import { stripImageData } from "./materialContext";

const MAX_STREAM_DEPTH = 32;
const MAX_STREAM_CONTENT_CHARS = 1_000_000;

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

  return normalizeContent(extractStreamContent(parsed, 0));
}

function extractStreamContent(value: unknown, depth: number): string {
  if (depth > MAX_STREAM_DEPTH) return "";
  if (typeof value === "string") {
    const parsed = parseJsonString(value);
    return parsed === null ? value : extractStreamContent(parsed, depth + 1) || value;
  }

  if (!value || typeof value !== "object") {
    return "";
  }

  const record = value as Record<string, unknown>;
  const yunaiContent = extractYunaiServiceContent(record, depth + 1);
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
    extractStreamContent(record.data, depth + 1) ||
    extractStreamContent(record.result, depth + 1)
  );
}

function extractYunaiServiceContent(record: Record<string, unknown>, depth: number): string {
  const processContent = extractYunaiProcessContent(record.process, depth + 1);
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
    return parsedOutput === null ? output : extractStreamContent(parsedOutput, depth + 1);
  }

  if (output && typeof output === "object") {
    const outputRecord = output as Record<string, unknown>;
    return readString(outputRecord.model_res) || extractStreamContent(outputRecord, depth + 1);
  }

  return "";
}

function extractYunaiProcessContent(value: unknown, depth: number): string {
  if (depth > MAX_STREAM_DEPTH) return "";
  if (typeof value === "string") {
    const parsed = parseJsonString(value);
    return parsed === null ? value : extractYunaiProcessContent(parsed, depth + 1);
  }

  if (!value || typeof value !== "object") {
    return "";
  }

  const record = value as Record<string, unknown>;
  const data = record.data;

  if (typeof data === "string") {
    const parsedData = parseJsonString(data);
    return parsedData === null ? data : extractYunaiProcessContent({ data: parsedData }, depth + 1);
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
  const normalized = content.slice(0, MAX_STREAM_CONTENT_CHARS).trim();
  if (!normalized) return { type: "ignore" };
  if (normalized === "生成答案" || normalized.startsWith("已完成思考")) {
    return { type: "thinkingDone" };
  }
  return { type: "content", content: content.slice(0, MAX_STREAM_CONTENT_CHARS) };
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
