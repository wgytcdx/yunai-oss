import { getSettings } from "../shared/settings";
import type { DebugLogEntry } from "../shared/types";
import { stripImageData } from "../shared/materialContext";
import { redactLogText, redactUrl } from "../shared/intranet/logRedact";

const YUNAI_DEBUG_LOGS_KEY = "yunaiDebugLogs";
const MAX_DEBUG_LOGS = 50;
const MAX_DEBUG_LOG_ENTRY_BYTES = 20_000;
const MAX_DEBUG_LOG_TOTAL_BYTES = 400_000;
const DEBUG_LOG_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
let debugLogWriteQueue: Promise<void> = Promise.resolve();

export async function getDebugLogsPage(
  page = 1,
  pageSize = 10
): Promise<{ logs: DebugLogEntry[]; total: number; page: number; pageSize: number; totalPages: number }> {
  const allLogs = await getAllDebugLogs();
  const safePageSize = clampNumber(Math.floor(pageSize), 1, 10);
  const total = allLogs.length;
  const totalPages = Math.max(1, Math.ceil(total / safePageSize));
  const safePage = clampNumber(Math.floor(page), 1, totalPages);
  const start = (safePage - 1) * safePageSize;
  return {
    logs: allLogs.slice(start, start + safePageSize),
    total,
    page: safePage,
    pageSize: safePageSize,
    totalPages
  };
}

async function getAllDebugLogs(): Promise<DebugLogEntry[]> {
  const stored = await chrome.storage.local.get(YUNAI_DEBUG_LOGS_KEY);
  const cutoff = Date.now() - DEBUG_LOG_RETENTION_MS;
  return ((stored[YUNAI_DEBUG_LOGS_KEY] as DebugLogEntry[] | undefined) ?? [])
    .filter((entry) => entry.createdAt >= cutoff)
    .slice(0, MAX_DEBUG_LOGS);
}

export async function clearDebugLogs(): Promise<void> {
  await enqueueDebugLogWrite(() => chrome.storage.local.set({ [YUNAI_DEBUG_LOGS_KEY]: [] }));
}

export async function appendDebugLog(entry: DebugLogEntry): Promise<void> {
  const settings = await getSettings();

  if (!settings.debugLog.enabled) {
    return;
  }

  const nextEntry = sanitizeDebugLogEntry({
    ...entry,
    requestBody: settings.debugLog.includeRequestBody ? entry.requestBody : undefined,
    responseText: settings.debugLog.includeResponseText ? entry.responseText : undefined
  });
  await enqueueDebugLogWrite(async () => {
    const logs = await getAllDebugLogs();
    await chrome.storage.local.set({
      [YUNAI_DEBUG_LOGS_KEY]: limitDebugLogs([nextEntry, ...logs.filter((item) => item.id !== entry.id)])
    });
  }).catch(() => console.warn("[芋艿] 本机日志写入失败，请检查扩展存储空间。"));
}

export async function updateDebugLog(id: string, patch: Partial<DebugLogEntry>): Promise<void> {
  const settings = await getSettings();

  if (!settings.debugLog.enabled) {
    return;
  }

  await enqueueDebugLogWrite(async () => {
    const logs = await getAllDebugLogs();
    const existing = logs.find((item) => item.id === id);
    const nextEntry = sanitizeDebugLogEntry({
      ...(existing ?? {
        id,
        createdAt: Date.now(),
        type: "request",
        status: "start"
      }),
      ...patch,
      requestBody: settings.debugLog.includeRequestBody ? patch.requestBody ?? existing?.requestBody : undefined,
      responseText: (patch.dshFinal || settings.debugLog.includeResponseText) ? patch.responseText ?? existing?.responseText : undefined
    } as DebugLogEntry);
    await chrome.storage.local.set({
      [YUNAI_DEBUG_LOGS_KEY]: limitDebugLogs([nextEntry, ...logs.filter((item) => item.id !== id)])
    });
  }).catch(() => console.warn("[芋艿] 本机日志写入失败，请检查扩展存储空间。"));
}

function enqueueDebugLogWrite(task: () => Promise<void>): Promise<void> {
  debugLogWriteQueue = debugLogWriteQueue.then(task, task);
  return debugLogWriteQueue;
}

function sanitizeDebugLogEntry(entry: DebugLogEntry): DebugLogEntry {
  entry = stripImageData({
    ...entry,
    ...(entry.error ? { error: redactLogText(entry.error) } : {}),
    ...(!entry.dshFinal && entry.responseText ? { responseText: redactLogText(entry.responseText) } : {})
  }) as DebugLogEntry;
  const serialized = JSON.stringify(entry);
  if (serialized.length <= MAX_DEBUG_LOG_ENTRY_BYTES) {
    return entry;
  }
  return {
    ...entry,
    requestBody: JSON.stringify(entry.requestBody ?? null).length > MAX_DEBUG_LOG_ENTRY_BYTES ? "[请求正文过长，已省略]" : entry.requestBody,
    responseText: !entry.dshFinal && entry.responseText && entry.responseText.length > 8000
      ? entry.responseText.slice(0, 8000) + "\n[响应已截断]" : entry.responseText
  };
}

export function sanitizeServiceUrlForLogs(url: string): string {
  return url.trim() ? redactUrl(url) || "[地址无效]" : "";
}

function limitDebugLogs(entries: DebugLogEntry[]): DebugLogEntry[] {
  const result: DebugLogEntry[] = [];
  let totalBytes = 0;
  let keptLargeReply = false;
  const cutoff = Date.now() - DEBUG_LOG_RETENTION_MS;
  for (const entry of entries) {
    if (entry.createdAt < cutoff || result.length >= MAX_DEBUG_LOGS) {
      continue;
    }
    const size = JSON.stringify(entry).length;
    if (entry.dshFinal && size > MAX_DEBUG_LOG_TOTAL_BYTES && !keptLargeReply) {
      keptLargeReply = true;
      result.push(entry);
      continue;
    }
    if (totalBytes + size > MAX_DEBUG_LOG_TOTAL_BYTES) continue;
    result.push(entry);
    totalBytes += size;
  }
  return result;
}

function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

export function createDebugLogId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
