import type { AssistantContextFile, DshQuestionState, DshToolEvent, SelectionAction } from "./types";
import { deriveIntranetTitle } from "./intranet/conversationTitle";
import { stripImageData } from "./materialContext";

export type HistoryTriggerSource = "selection" | "floatingButton" | "pageAction" | "followUp" | "shortcut" | "toolbar";
export type HistoryMessageStatus = "streaming" | "done" | "error" | "stopped";

export interface HistoryMessage {
  id: string;
  createdAt: number;
  completedAt?: number;
  role: "assistant" | "user";
  content: string;
  action: SelectionAction;
  triggerSource: HistoryTriggerSource;
  status: HistoryMessageStatus;
  rating?: "like" | "dislike";
  sourceText: string;
  sourceFiles?: AssistantContextFile[];
  imageName?: string;
  userQuestion?: string;
  thinkingDurationMs?: number;
  /** DSH 模式下本轮从开始到完成的耗时，用于折叠过程标题。 */
  processDurationMs?: number;
  stopReason?: string;
  kind?: "ai" | "skill";
  /** DSH 模式下的工具调用记录 */
  toolEvents?: DshToolEvent[];
  /** DSH 模式下的提问/选项卡片 */
  dshQuestions?: DshQuestionState[];
}

export function messageTimestamp(message: HistoryMessage): { iso: string; label: string } | null {
  if (message.status === "streaming") return null;
  const isUser = message.role === "user";
  const end = message.completedAt ?? (message.processDurationMs == null ? undefined : message.createdAt + message.processDurationMs);
  const date = new Date(isUser ? message.createdAt : end ?? message.createdAt);
  if (!Number.isFinite(date.getTime())) return null;
  return { iso: date.toISOString(), label: date.toLocaleString("zh-CN", { hour12: false }) };
}

export interface ConversationRecord {
  id: string;
  revision: number;
  createdAt: number;
  updatedAt: number;
  title: string;
  baseConversationText: string;
  contextLabel: string;
  contextPrivacy: string;
  messages: HistoryMessage[];
  parentId?: string;
  extensionOnly?: boolean;
  favorite?: boolean;
  archivedAt?: number;
  titleEdited?: boolean;
  /** DSH 插件会话 ID，用于连续追问 */
  dshSessionId?: string;
}

export interface ConversationSearchQuery {
  keyword?: string;
  from?: number;
  to?: number;
  sortBy?: "createdAt" | "updatedAt";
  offset?: number;
  limit?: number;
  favoriteOnly?: boolean;
  archivedOnly?: boolean;
}

export interface ConversationSearchItem {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  turnCount: number;
  snippet: string;
  snippetRole?: "assistant" | "user";
  favorite: boolean;
  archivedAt?: number;
  extensionOnly?: boolean;
}

export interface ConversationSearchPage {
  items: ConversationSearchItem[];
  hasMore: boolean;
}

export interface SaveConversationResult {
  id: string;
  revision: number;
  forked: boolean;
}

export type ConversationMetaChange =
  | { type: "rename"; title: string }
  | { type: "favorite"; favorite: boolean }
  | { type: "archive" }
  | { type: "restore" }
  | { type: "delete" };

const DB_NAME = "yunai-conversation-history";
const STORE_NAME = "conversations";
const DB_VERSION = 1;
const SEARCH_CACHE_TTL_MS = 3 * 60_000;
let dbPromise: Promise<IDBDatabase> | null = null;

interface IndexedMessagePreview {
  role: "assistant" | "user";
  content: string;
  lowered: string;
}

interface IndexedConversationEntry {
  id: string;
  title: string;
  loweredTitle: string;
  createdAt: number;
  updatedAt: number;
  turnCount: number;
  favorite: boolean;
  archivedAt?: number;
  extensionOnly?: boolean;
  messages: IndexedMessagePreview[];
  defaultPreview?: IndexedMessagePreview;
}

let searchIndexCache: Map<string, IndexedConversationEntry> | null = null;
let searchIndexPromise: Promise<Map<string, IndexedConversationEntry>> | null = null;
let searchIndexTimer: ReturnType<typeof setTimeout> | null = null;

function touchSearchIndexCache(): void {
  if (searchIndexTimer) clearTimeout(searchIndexTimer);
  searchIndexTimer = setTimeout(() => {
    searchIndexCache = null;
    searchIndexTimer = null;
  }, SEARCH_CACHE_TTL_MS);
}

function invalidateSearchIndexCache(): void {
  searchIndexCache = null;
  if (searchIndexTimer) clearTimeout(searchIndexTimer);
  searchIndexTimer = null;
}

function toIndexedEntry(record: ConversationRecord): IndexedConversationEntry {
  const messages = record.messages.map((message) => ({
    role: (message.role === "user" ? "user" : "assistant") as IndexedMessagePreview["role"],
    content: typeof message.content === "string" ? message.content : "",
    lowered: typeof message.content === "string" ? message.content.toLocaleLowerCase() : ""
  }));
  let defaultPreview: IndexedMessagePreview | undefined;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    if (messages[index].content.trim()) {
      defaultPreview = messages[index];
      break;
    }
  }
  return {
    id: record.id,
    title: typeof record.title === "string" ? record.title : "未命名对话",
    loweredTitle: typeof record.title === "string" ? record.title.toLocaleLowerCase() : "未命名对话",
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    turnCount: record.messages.filter((message) => message.role === "assistant").length,
    favorite: Boolean(record.favorite),
    archivedAt: record.archivedAt,
    extensionOnly: record.extensionOnly,
    messages,
    defaultPreview
  };
}

function upsertSearchIndexEntry(record: ConversationRecord): void {
  if (!searchIndexCache) return;
  searchIndexCache.set(record.id, toIndexedEntry(record));
  touchSearchIndexCache();
}

async function getSearchIndex(): Promise<Map<string, IndexedConversationEntry>> {
  if (searchIndexCache) {
    touchSearchIndexCache();
    return searchIndexCache;
  }
  searchIndexPromise ??= (async () => {
    const db = await openDb();
    return new Promise<Map<string, IndexedConversationEntry>>((resolve, reject) => {
      const map = new Map<string, IndexedConversationEntry>();
      const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).openCursor();
      request.onsuccess = () => {
        const cursor = request.result;
        if (!cursor) {
          searchIndexCache = map;
          touchSearchIndexCache();
          resolve(map);
          return;
        }
        const record = cursor.value as ConversationRecord;
        map.set(record.id, toIndexedEntry(record));
        cursor.continue();
      };
      request.onerror = () => reject(request.error ?? new Error("读取历史索引失败。"));
    });
  })().finally(() => {
    searchIndexPromise = null;
  });
  return searchIndexPromise;
}

export function deriveConversationTitle(messages: HistoryMessage[]): string {
  const first = messages[0];
  if (!first) return "未命名对话";
  const sample = first.role === "user"
    ? first.content
    : first.sourceFiles?.[0]?.name || first.sourceText || first.content;
  return deriveIntranetTitle({ action: first.action, text: sample });
}

export async function getConversation(id: string): Promise<ConversationRecord | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(id);
    request.onsuccess = () => resolve((request.result as ConversationRecord | undefined) ?? null);
    request.onerror = () => reject(request.error ?? new Error("读取历史对话失败。"));
  });
}

export async function saveConversation(record: ConversationRecord, expectedRevision: number): Promise<SaveConversationResult> {
  if (!record.id || !record.messages.length) throw new Error("对话记录不能为空。");
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    const request = store.get(record.id);
    let result: SaveConversationResult | null = null;
    let indexedRecord: ConversationRecord | null = null;
    request.onsuccess = () => {
      const previous = request.result as ConversationRecord | undefined;
      const conflict = previous ? previous.revision !== expectedRevision : expectedRevision !== 0;
      const id = conflict ? createConversationId() : record.id;
      const now = Date.now();
      const next: ConversationRecord = {
        ...record,
        extensionOnly: previous?.extensionOnly || record.extensionOnly,
        id,
        revision: conflict ? 1 : expectedRevision + 1,
        createdAt: conflict ? now : record.createdAt,
        updatedAt: now,
        title: conflict ? `${previous?.title ?? record.title}（续聊）` : previous?.titleEdited ? previous.title : record.title,
        titleEdited: conflict ? false : previous?.titleEdited ?? record.titleEdited,
        favorite: conflict ? false : previous?.favorite ?? record.favorite,
        archivedAt: conflict ? undefined : previous ? previous.archivedAt : record.archivedAt,
        ...(conflict ? { parentId: record.id } : {})
      };
      store.put(stripImageData(next));
      result = { id, revision: next.revision, forked: conflict };
      indexedRecord = next;
    };
    transaction.oncomplete = () => {
      if (indexedRecord) upsertSearchIndexEntry(indexedRecord);
      resolve(result!);
    };
    transaction.onerror = () => { invalidateSearchIndexCache(); reject(transaction.error ?? new Error("保存历史对话失败。")); };
    transaction.onabort = () => { invalidateSearchIndexCache(); reject(transaction.error ?? new Error("保存历史对话已中止。")); };
  });
}

export async function updateConversationMeta(id: string, change: ConversationMetaChange): Promise<ConversationRecord> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    const request = store.get(id);
    let updated: ConversationRecord | null = null;
    request.onsuccess = () => {
      const record = request.result as ConversationRecord | undefined;
      if (!record) {
        transaction.abort();
        reject(new Error("这段对话已不存在。"));
        return;
      }
      if (change.type === "delete") {
        updated = record;
        store.delete(id);
        return;
      }
      if (change.type === "rename") {
        const title = change.title.replace(/\s+/gu, " ").trim().slice(0, 80);
        if (!title) {
          transaction.abort();
          reject(new Error("对话名称不能为空。"));
          return;
        }
        updated = { ...record, title, titleEdited: true };
      } else if (change.type === "favorite") {
        updated = { ...record, favorite: change.favorite };
      } else if (change.type === "archive") {
        updated = { ...record, archivedAt: Date.now() };
      } else {
        updated = { ...record, archivedAt: undefined };
      }
      updated.updatedAt = Date.now();
      store.put(updated);
    };
    transaction.oncomplete = () => {
      if (change.type === "delete") {
        searchIndexCache?.delete(id);
        touchSearchIndexCache();
      } else if (updated) {
        upsertSearchIndexEntry(updated);
      }
      resolve(updated!);
    };
    transaction.onerror = () => { invalidateSearchIndexCache(); reject(transaction.error ?? new Error("更新对话失败。")); };
    transaction.onabort = () => { invalidateSearchIndexCache(); reject(transaction.error ?? new Error("更新对话已中止。")); };
  });
}

export function formatConversationTranscript(record: ConversationRecord): string {
  const lines = [`# ${record.title}`, "", `创建于：${new Date(record.createdAt).toLocaleString("zh-CN")}`, ""];
  for (const message of record.messages) {
    lines.push(`## ${message.role === "user" ? "我" : "AI"} · ${messageTimestamp(message)?.label ?? "生成中"}`, "", message.content || "（无内容）", "");
    if (message.imageName) lines.push(`> 图片：${message.imageName}（原图未保存）`, "");
    if (message.status === "stopped") lines.push(`> ${message.stopReason || "生成已中断，内容未完成。"}`, "");
  }
  return stripImageData(lines.join("\n"));
}

export async function searchConversations(query: ConversationSearchQuery): Promise<ConversationSearchPage> {
  const sortBy = query.sortBy === "createdAt" ? "createdAt" : "updatedAt";
  const from = Number.isFinite(query.from) ? Math.max(0, query.from!) : undefined;
  const to = Number.isFinite(query.to) ? Math.max(0, query.to!) : undefined;
  if (from !== undefined && to !== undefined && from > to) return { items: [], hasMore: false };
  const terms = (query.keyword ?? "").trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  const offset = Math.max(0, Math.floor(query.offset ?? 0));
  const limit = Math.min(50, Math.max(1, Math.floor(query.limit ?? 20)));

  const index = await getSearchIndex();
  const entries = Array.from(index.values()).sort((a, b) =>
    (b[sortBy] - a[sortBy]) || (b.id < a.id ? -1 : b.id > a.id ? 1 : 0)
  );
  const items: ConversationSearchItem[] = [];
  let matched = 0;
  for (const entry of entries) {
    const stamp = entry[sortBy];
    if (from !== undefined && stamp < from) continue;
    if (to !== undefined && stamp > to) continue;
    if (query.archivedOnly ? !entry.archivedAt : Boolean(entry.archivedAt)) continue;
    if (query.favoriteOnly && !entry.favorite) continue;
    const item = toSearchItem(entry, terms);
    if (!item) continue;
    if (matched >= offset) {
      if (items.length === limit) {
        return { items, hasMore: true };
      }
      items.push(item);
    }
    matched += 1;
  }
  return { items, hasMore: false };
}

function toSearchItem(record: IndexedConversationEntry, terms: string[]): ConversationSearchItem | null {
  const unmatched = terms.length ? terms.filter((term) => !record.loweredTitle.includes(term)) : [];
  let matchingMessage: IndexedMessagePreview | undefined;
  if (unmatched.length) {
    const remaining = new Set(unmatched);
    for (const message of record.messages) {
      for (const term of remaining) {
        if (message.lowered.includes(term)) {
          remaining.delete(term);
          matchingMessage ??= message;
        }
      }
      if (!remaining.size) break;
    }
    if (remaining.size) return null;
  }
  const previewMessage = matchingMessage ?? record.defaultPreview;
  const preview = (previewMessage?.content ?? "").replace(/\s+/gu, " ").trim();
  const loweredPreview = preview.toLocaleLowerCase();
  const firstTerm = terms.find((term) => loweredPreview.includes(term));
  const matchIndex = firstTerm ? loweredPreview.indexOf(firstTerm) : 0;
  const snippet = preview.slice(Math.max(0, matchIndex - 30), matchIndex + 110);
  return {
    id: record.id,
    title: record.title,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    turnCount: record.turnCount,
    snippet: snippet || "尚无回复内容",
    snippetRole: previewMessage?.role,
    favorite: record.favorite,
    archivedAt: record.archivedAt,
    extensionOnly: record.extensionOnly
  };
}


export async function listAllConversations(): Promise<ConversationRecord[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve((request.result as ConversationRecord[]) ?? []);
    request.onerror = () => reject(request.error ?? new Error("读取全部历史对话失败。"));
  });
}

export async function importConversations(
  records: ConversationRecord[],
  mode: "merge" | "replace" = "merge"
): Promise<{ imported: number; skipped: number }> {
  if (!records.length) return { imported: 0, skipped: 0 };
  const db = await openDb();
  const existing = mode === "replace" ? [] : await listAllConversations();
  const known = new Set(existing.map((record) => record.id));
  const valid = records.map((record) => normalizeImportedConversation(record)).filter((record): record is ConversationRecord => Boolean(record));
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    let imported = 0;
    let skipped = records.length - valid.length;
    const written: ConversationRecord[] = [];
    for (const record of valid) {
      if (known.has(record.id)) { skipped += 1; continue; }
      const sanitized = stripImageData(record) as ConversationRecord;
      store.put(sanitized);
      written.push(sanitized);
      known.add(record.id);
      imported += 1;
    }
    transaction.oncomplete = () => { written.forEach(upsertSearchIndexEntry); resolve({ imported, skipped }); };
    transaction.onerror = () => { invalidateSearchIndexCache(); reject(transaction.error ?? new Error("导入历史对话失败。")); };
    transaction.onabort = () => { invalidateSearchIndexCache(); reject(transaction.error ?? new Error("导入历史对话已中止。")); };
  });
}

function normalizeImportedConversation(value: unknown): ConversationRecord | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<ConversationRecord>;
  if (typeof raw.id !== "string" || !raw.id.trim() || !Array.isArray(raw.messages)) return null;
  const messages = raw.messages.map((message, index) => normalizeImportedMessage(message, `${raw.id}-${index}`)).filter((message): message is HistoryMessage => Boolean(message));
  if (!messages.length) return null;
  const now = Date.now();
  return {
    ...(raw as ConversationRecord),
    id: raw.id,
    revision: Number.isFinite(raw.revision) ? Number(raw.revision) : 0,
    createdAt: Number.isFinite(raw.createdAt) ? Number(raw.createdAt) : now,
    updatedAt: Number.isFinite(raw.updatedAt) ? Number(raw.updatedAt) : now,
    title: typeof raw.title === "string" && raw.title.trim() ? raw.title : "未命名对话",
    baseConversationText: typeof raw.baseConversationText === "string" ? raw.baseConversationText : "",
    contextLabel: typeof raw.contextLabel === "string" ? raw.contextLabel : "",
    contextPrivacy: typeof raw.contextPrivacy === "string" ? raw.contextPrivacy : "本地记录",
    messages
  };
}

function normalizeImportedMessage(value: unknown, fallbackId: string): HistoryMessage | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Partial<HistoryMessage>;
  if (!(["user", "assistant"] as const).includes(raw.role as "user" | "assistant") || typeof raw.content !== "string") return null;
  const actions = ["explain", "summarize", "translate", "expand", "condense", "custom"] as const;
  const triggers = ["selection", "floatingButton", "pageAction", "followUp", "shortcut", "toolbar"] as const;
  const statuses = ["streaming", "done", "error", "stopped"] as const;
  return {
    ...(raw as HistoryMessage),
    id: typeof raw.id === "string" && raw.id ? raw.id : fallbackId,
    createdAt: Number.isFinite(raw.createdAt) ? Number(raw.createdAt) : Date.now(),
    role: raw.role === "user" ? "user" : "assistant",
    content: raw.content,
    action: actions.includes(raw.action as typeof actions[number]) ? raw.action! : "custom",
    triggerSource: triggers.includes(raw.triggerSource as typeof triggers[number]) ? raw.triggerSource! : "shortcut",
    status: statuses.includes(raw.status as typeof statuses[number]) ? raw.status! : "done",
    sourceText: typeof raw.sourceText === "string" ? raw.sourceText : ""
  };
}

function createConversationId(): string {
  return `chat-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt");
        store.createIndex("updatedAt", "updatedAt");
      }
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => {
        request.result.close();
        dbPromise = null;
        searchIndexCache = null;
      };
      resolve(request.result);
    };
    request.onerror = () => reject(request.error ?? new Error("打开历史对话数据库失败。"));
  });
  dbPromise = opening.catch((error: unknown) => {
    dbPromise = null;
    throw error;
  });
  return dbPromise;
}
