<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { Archive, ArrowLeft, Bell, Camera, Clock3, Copy, Download, FileSearch, FileText, History, Palette, PanelRight, Pencil, RotateCcw, Send, Settings, Sparkles, Star, Trash2, Wrench, X } from "lucide-vue-next";
import { getSettings, saveSettings } from "../shared/settings";
import { DEFAULT_APPEARANCE, normalizeAppearance, THEME_MODE_OPTIONS, THEME_STYLE_OPTIONS, updateAppearanceInStorage } from "../shared/theme";
import type { AppearanceConfig, ThemeMode, ThemeStyle } from "../shared/types";
import { getSelectedServiceLabel, getServiceReadiness } from "../shared/aiService";
import { describeAssistantContext, includedContextCharacters } from "../shared/assistantContext";
import type { SidePanelDraftRequestMessage, SidePanelHistoryRequestMessage } from "../shared/browserEntry";
import { TOOLS_KEY, type ToolsStore } from "../shared/pageTools";
import { formatConversationTranscript, messageTimestamp } from "../shared/conversationHistory";
import type { ConversationMetaChange, ConversationRecord, ConversationSearchItem, ConversationSearchPage } from "../shared/conversationHistory";
import { readRecentTasks, type RecentTask } from "../shared/recentTasks";
import { desktopRequest, isDesktopPaired } from "../shared/desktopBridge";
import type {
  AssistantContextFile,
  NavigationSearchResult,
  NavigationSearchSource,
  RuntimeMessage
} from "../shared/types";

const searchResults = ref<NavigationSearchResult[]>([]);
let currentWindowId: number | undefined;
function openSidePanel(conversationId?: string, handoff?: { question?: string; contextFiles?: AssistantContextFile[]; autoSubmit?: boolean }): void {
  const windowId = currentWindowId;
  if (windowId === undefined || !chrome.sidePanel?.open) {
    const query = conversationId ? `?conversationId=${encodeURIComponent(conversationId)}` : "";
    void chrome.tabs.create({ url: chrome.runtime.getURL(`sidepanel.html${query}`) });
    return;
  }
  const opening = chrome.sidePanel.open({ windowId });
  const writing = conversationId ? chrome.runtime.sendMessage({
    type: "yunai:queueSidePanelHistory", windowId, conversationId
  } satisfies SidePanelHistoryRequestMessage).then((response: { ok?: boolean; error?: string }) => {
    if (!response?.ok) throw new Error(response?.error || "无法打开历史对话。");
  }) : handoff ? chrome.runtime.sendMessage({
    type: "yunai:queueSidePanelDraft",
    windowId,
    question: handoff.question,
    contextFiles: handoff.contextFiles,
    action: "custom",
    autoSubmit: handoff.autoSubmit
  } satisfies SidePanelDraftRequestMessage).then((response: { ok?: boolean; error?: string }) => {
    if (!response?.ok) throw new Error(response?.error || "无法传递提问草稿。");
  }) : Promise.resolve();
  void Promise.all([opening, writing]).then(async () => {
    if (handoff?.autoSubmit) {
      askDraft.value = "";
      question.value = "";
      contextFiles.value = [];
      await Promise.all([saveAskDraft(""), savePopupContextFiles([])]);
    }
    window.close();
  })
    .catch(() => { submitError.value = "无法打开侧栏，请在浏览器侧栏菜单中选择芋艿。"; });
}
function openSidePanelWithDraft(autoSubmit = false): void {
  const currentQuestion = inputMode.value === "ask" ? question.value : askDraft.value;
  if (!currentQuestion.trim() && !contextFiles.value.length) {
    openSidePanel();
    return;
  }
  openSidePanel(undefined, { question: currentQuestion, contextFiles: contextFiles.value, autoSubmit });
}
function openPageTools(tool?: string): void {
  const suffix = tool ? `?tool=${encodeURIComponent(tool)}` : "";
  void chrome.tabs.create({ url: chrome.runtime.getURL(`tools.html${suffix}`) });
}
const searchError = ref("");
const question = ref("");
const questionInput = ref<HTMLTextAreaElement | null>(null);
const submitError = ref("");
const desktopConnection = ref("");
const serviceLabel = ref("");
const serviceWarning = ref("");
const unreadMonitorNotices = ref(0);
const appearance = ref<AppearanceConfig>({ ...DEFAULT_APPEARANCE });
const themeOpen = ref(false);
const currentStyleLabel = computed(() => THEME_STYLE_OPTIONS.find((item) => item.id === appearance.value.style)?.label ?? "Antigravity");

async function changePopupStyle(style: ThemeStyle): Promise<void> {
  appearance.value = await updateAppearanceInStorage({ style });
}

async function changePopupMode(mode: ThemeMode): Promise<void> {
  appearance.value = await updateAppearanceInStorage({ mode });
}
const submitting = ref(false);
const searching = ref(false);
const contextFiles = ref<AssistantContextFile[]>(
  import.meta.env.DEV && new URLSearchParams(window.location.search).has("contextDemo")
    ? [
        { id: "demo-pdf", name: "更新操作步骤.pdf", extension: ".pdf", content: "本地文件演示内容" },
        { id: "demo-docx", name: "项目交付说明.docx", extension: ".docx", content: "第二个本地文件演示内容" }
      ]
    : []
);
const recentTasks = ref<RecentTask[]>([]);
const showAllRecent = ref(false);
const inputMode = ref<"ask" | "search">("ask");
const sourceFilter = ref<NavigationSearchSource | "all">("all");
const searchDismissed = ref(false);
const activeResultIndex = ref(-1);
const pendingSearchCount = ref(0);
let searchTimer = 0;
let searchRequestId = 0;
const historyOpen = ref(false);
const historyKeyword = ref("");
const historyFrom = ref("");
const historyTo = ref("");
const historySort = ref<"updatedAt" | "createdAt">("updatedAt");
const historyItems = ref<ConversationSearchItem[]>([]);
const historyHasMore = ref(false);
const historyLoading = ref(false);
const historyError = ref("");
const historyFeedback = ref("");
const historyFavoriteOnly = ref(false);
const historyArchivedOnly = ref(false);
const previewRecord = ref<ConversationRecord | null>(null);
const previewLoading = ref(false);
const historyActionBusy = ref(false);
const editingTitle = ref(false);
const editedTitle = ref("");
const askDraft = ref("");
const searchDraft = ref("");
const askTemplates = [
  { label: "整理会议纪要", prompt: "请把以下会议记录整理为：会议结论、待办事项（负责人和截止时间）、未决问题。\n\n" },
  { label: "拆解需求", prompt: "请把以下需求拆解为目标、用户场景、功能清单、验收标准和待确认问题。\n\n" },
  { label: "起草回复", prompt: "请根据以下背景起草一封简洁、礼貌的工作回复，并保留需要我补充的信息。\n\n" }
];
let historyTimer = 0;
let historyRequestId = 0;
let draftTimer = 0;
const POPUP_DRAFT_KEY = "yunai:popupAskDraft";
const POPUP_CONTEXT_FILES_KEY = "yunai:popupContextFiles";

const groupedResults = computed(() => {
  const groups: Array<{ source: NavigationSearchSource; label: string; results: NavigationSearchResult[] }> = [
    { source: "localFile", label: "本地文件", results: [] },
    { source: "bookmark", label: "书签", results: [] },
    { source: "urlFolder", label: "URL 快捷方式", results: [] },
    { source: "history", label: "历史记录", results: [] }
  ];

  for (const item of searchResults.value) {
    const group = groups.find((candidate) => candidate.source === item.source);
    group?.results.push(item);
  }

  return groups.filter((group) => group.results.length > 0);
});

const visibleGroups = computed(() => groupedResults.value.filter((group) => sourceFilter.value === "all" || group.source === sourceFilter.value));
const flatResults = computed(() => visibleGroups.value.flatMap((group) => group.results));
const resultIndexById = computed(() => new Map(flatResults.value.map((item, index) => [item.id, index])));
const visibleRecentTasks = computed(() => showAllRecent.value ? recentTasks.value : recentTasks.value.slice(0, 3));
const contextLabel = computed(() => contextFiles.value.length ? `已添加 ${contextFiles.value.length} 项资料` : "全新对话");

onBeforeUnmount(() => {
  window.clearTimeout(searchTimer);
  window.clearTimeout(historyTimer);
  window.clearTimeout(draftTimer);
});

watch(question, (value) => {
  window.clearTimeout(searchTimer);
  searchRequestId += 1;
  searchDismissed.value = false;
  if (inputMode.value === "ask") {
    askDraft.value = value;
    searchResults.value = [];
    searching.value = false;
    window.clearTimeout(draftTimer);
    draftTimer = window.setTimeout(() => void saveAskDraft(value), 300);
    return;
  }
  searchDraft.value = value;
  const query = value.trim();

  if (!query) {
    searchResults.value = [];
    searchError.value = "";
    searching.value = false;
    activeResultIndex.value = -1;
    return;
  }

  searching.value = true;
  searchError.value = "";
  searchTimer = window.setTimeout(() => {
    void searchNavigation(query);
  }, 220);
});

onMounted(async () => {
  if (chrome.windows?.getCurrent) void chrome.windows.getCurrent().then((window) => { currentWindowId = window.id; });
  const [tasks, draft, savedFiles, settings] = await Promise.all([readRecentTasks(), loadAskDraft(), loadPopupContextFiles(), getSettings()]);
  appearance.value = normalizeAppearance(settings.appearance);
  serviceLabel.value = getSelectedServiceLabel(settings);
  recentTasks.value = tasks.slice(0, 8);
  if (!contextFiles.value.length && savedFiles.length) contextFiles.value = savedFiles;
  if (!askDraft.value) askDraft.value = draft;
  if (inputMode.value === "ask" && !question.value) {
    question.value = askDraft.value;
  }
  let paired = false;
  if (typeof chrome !== "undefined" && chrome.storage?.local) {
    void chrome.storage.local.get(TOOLS_KEY).then((stored) => {
      const store = stored[TOOLS_KEY] as ToolsStore | undefined;
      unreadMonitorNotices.value = store?.notices?.filter((item) => !item.read).length ?? 0;
    }).catch(() => undefined);
    if (await isDesktopPaired()) {
      paired = true;
      serviceLabel.value = settings.serviceMode === "dsh" ? "Windows 桌面配对不支持 DSH；请在设置中断开配对" : `Windows 桌面版 · ${serviceLabel.value}`;
      try { await desktopRequest("ping"); desktopConnection.value = "Windows 桌面版已连接"; }
      catch { desktopConnection.value = "Windows 桌面版未运行，AI 与共享历史暂不可用"; }
    }
  }
  const readiness = getServiceReadiness(settings, paired);
  serviceWarning.value = readiness.ready ? "" : readiness.message;
  window.setTimeout(() => questionInput.value?.focus(), 0);
});

async function enableDemoModeQuickly(): Promise<void> {
  const settings = await getSettings();
  await saveSettings({ ...settings, demoMode: true });
  serviceWarning.value = "";
  serviceLabel.value = `${getSelectedServiceLabel(settings)} · 离线示例`;
}

async function loadPopupContextFiles(): Promise<AssistantContextFile[]> {
  if (typeof chrome === "undefined" || !chrome.storage?.session) return [];
  const stored = await chrome.storage.session.get(POPUP_CONTEXT_FILES_KEY).catch(() => ({})) as Record<string, unknown>;
  return Array.isArray(stored[POPUP_CONTEXT_FILES_KEY]) ? stored[POPUP_CONTEXT_FILES_KEY] as AssistantContextFile[] : [];
}

async function savePopupContextFiles(files: AssistantContextFile[]): Promise<void> {
  if (typeof chrome === "undefined" || !chrome.storage?.session) return;
  if (files.length) await chrome.storage.session.set({ [POPUP_CONTEXT_FILES_KEY]: files.map((file) => ({ ...file })) }).catch(() => undefined);
  else await chrome.storage.session.remove(POPUP_CONTEXT_FILES_KEY).catch(() => undefined);
}

async function loadAskDraft(): Promise<string> {
  if (typeof chrome === "undefined" || !chrome.storage?.session) return "";
  const stored = await chrome.storage.session.get(POPUP_DRAFT_KEY).catch(() => ({})) as Record<string, unknown>;
  return typeof stored[POPUP_DRAFT_KEY] === "string" ? stored[POPUP_DRAFT_KEY] : "";
}

async function saveAskDraft(value: string): Promise<void> {
  if (typeof chrome === "undefined" || !chrome.storage?.session) return;
  if (value.trim()) await chrome.storage.session.set({ [POPUP_DRAFT_KEY]: value }).catch(() => undefined);
  else await chrome.storage.session.remove(POPUP_DRAFT_KEY).catch(() => undefined);
}

watch([historyKeyword, historyFrom, historyTo, historySort, historyFavoriteOnly, historyArchivedOnly], () => {
  if (!historyOpen.value) return;
  window.clearTimeout(historyTimer);
  historyTimer = window.setTimeout(() => void loadHistory(false), 250);
});

watch(historyOpen, async open => {
  await nextTick();
  document.querySelector<HTMLElement>(open ? ".history-back" : '[aria-label="查看历史对话"]')?.focus();
});
function openHistory(): void {
  historyOpen.value = true;
  previewRecord.value = null;
  historyFeedback.value = "";
  void loadHistory(false);
}

function setHistoryRange(days: number | null): void {
  if (days === null) {
    historyFrom.value = "";
    historyTo.value = "";
    return;
  }
  const today = new Date();
  const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - days + 1);
  const format = (value: Date) => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  historyFrom.value = format(from);
  historyTo.value = format(today);
}

function dateBoundary(value: string, endOfDay: boolean): number | undefined {
  if (!value) return undefined;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return undefined;
  return new Date(year, month - 1, day, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0).getTime();
}

async function loadHistory(append: boolean): Promise<void> {
  if (append && (historyLoading.value || !historyHasMore.value)) return;
  const requestId = ++historyRequestId;
  const from = dateBoundary(historyFrom.value, false);
  const to = dateBoundary(historyTo.value, true);
  if (from !== undefined && to !== undefined && from > to) {
    historyItems.value = [];
    historyHasMore.value = false;
    historyError.value = "开始日期不能晚于结束日期。";
    historyLoading.value = false;
    return;
  }
  if (!append) {
    historyItems.value = [];
    historyHasMore.value = false;
  }
  historyLoading.value = true;
  historyError.value = "";
  const response = (await (typeof chrome !== "undefined" && chrome.runtime?.sendMessage
    ? chrome.runtime.sendMessage({
        type: "yunai:searchConversations",
        payload: {
          keyword: historyKeyword.value,
          from,
          to,
          sortBy: historySort.value,
          favoriteOnly: historyFavoriteOnly.value,
          archivedOnly: historyArchivedOnly.value,
          offset: append ? historyItems.value.length : 0,
          limit: 20
        }
      } satisfies RuntimeMessage)
    : Promise.resolve({ ok: false, error: "请在 Chrome 扩展中查看历史对话。" }))
    .catch(() => ({ ok: false, error: "读取历史对话失败，请重试。" }))) as {
      ok?: boolean;
      page?: ConversationSearchPage;
      error?: string;
    };
  if (requestId !== historyRequestId) return;
  historyLoading.value = false;
  if (!response.ok || !response.page) {
    historyError.value = response.error ?? "读取历史对话失败，请重试。";
    return;
  }
  historyItems.value = append ? [...historyItems.value, ...response.page.items] : response.page.items;
  historyHasMore.value = response.page.hasMore;
}

async function openHistoryPreview(item: ConversationSearchItem): Promise<void> {
  previewLoading.value = true;
  historyError.value = "";
  const response = (await chrome.runtime.sendMessage({
    type: "yunai:getConversation",
    payload: { id: item.id }
  } satisfies RuntimeMessage).catch(() => null)) as { ok?: boolean; record?: ConversationRecord | null; error?: string } | null;
  previewLoading.value = false;
  if (!response?.ok || !response.record) {
    historyError.value = response?.error ?? "读取对话内容失败。";
    return;
  }
  previewRecord.value = response.record;
  editedTitle.value = response.record.title;
  editingTitle.value = false;
  historyFeedback.value = "";
}

async function updateHistory(id: string, change: ConversationMetaChange): Promise<void> {
  if (historyActionBusy.value) return;
  if (change.type === "delete" && !window.confirm("确认永久删除这段对话历史？删除后不可恢复。")) return;
  historyActionBusy.value = true;
  historyError.value = "";
  const response = (await chrome.runtime.sendMessage({
    type: "yunai:updateConversationMeta",
    payload: { id, change }
  } satisfies RuntimeMessage).catch(() => null)) as { ok?: boolean; record?: ConversationRecord; error?: string } | null;
  historyActionBusy.value = false;
  if (!response?.ok || !response.record) {
    historyError.value = response?.error ?? "更新对话失败，请重试。";
    return;
  }
  if (change.type === "delete") {
    if (previewRecord.value?.id === id) previewRecord.value = null;
    historyFeedback.value = "已删除对话。";
    await loadHistory(false);
    return;
  }
  if (previewRecord.value?.id === id) previewRecord.value = response.record;
  if (change.type === "rename") {
    editingTitle.value = false;
    editedTitle.value = response.record.title;
  }
  historyFeedback.value = change.type === "archive" ? "已归档，可切换到“已归档”恢复。" : change.type === "restore" ? "已恢复对话。" : "已更新对话。";
  await loadHistory(false);
}

async function saveHistoryTitle(): Promise<void> {
  if (!previewRecord.value) return;
  await updateHistory(previewRecord.value.id, { type: "rename", title: editedTitle.value });
}

async function copyHistoryTranscript(): Promise<void> {
  if (!previewRecord.value) return;
  try {
    await navigator.clipboard.writeText(formatConversationTranscript(previewRecord.value));
    historyFeedback.value = "已复制完整对话。";
  } catch {
    historyError.value = "复制失败，请检查浏览器剪贴板权限。";
  }
}

function exportHistoryTranscript(): void {
  if (!previewRecord.value) return;
  const content = formatConversationTranscript(previewRecord.value);
  const blobUrl = URL.createObjectURL(new Blob([content], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = `${previewRecord.value.title.replace(/[\\/:*?"<>|]/gu, "-").slice(0, 60) || "历史对话"}.md`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 30_000);
  historyFeedback.value = "已导出 Markdown 文件。";
}

function resumeHistory(item: Pick<ConversationSearchItem, "id">): void {
  openSidePanel(item.id);
}

function formatHistoryTime(value: number): string {
  return new Date(value).toLocaleString("zh-CN", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
}

async function openOptions(): Promise<void> {
  await chrome.runtime.openOptionsPage();
}

async function openCurrentPageAssistant(
  mode: "chat",
  initialQuestion?: string,
  preferActiveSelection = false,
  includePageContext = false
): Promise<void> {
  if (submitting.value) return;
  submitting.value = true;
  submitError.value = "";
  const response = (await chrome.runtime.sendMessage({
    type: "yunai:openAssistant",
    payload: {
      source: "toolbar",
      mode,
      preferActiveSelection,
      includePageContext,
      initialQuestion,
      autoSubmit: Boolean(initialQuestion)
    }
  } satisfies RuntimeMessage).catch(() => null)) as { ok?: boolean; error?: string } | null;
  submitting.value = false;
  if (!response?.ok) {
    submitError.value = response?.error ?? "无法打开当前页助手。";
    return;
  }
  window.close();
}

async function startScreenshotRecognition(): Promise<void> {
  if (submitting.value) return;
  submitting.value = true;
  submitError.value = "";
  const response = (await chrome.runtime
    .sendMessage({ type: "yunai:captureScreenshotExplore" } satisfies RuntimeMessage)
    .catch(() => null)) as { ok?: boolean; error?: string } | null;
  submitting.value = false;

  if (!response?.ok) {
    submitError.value = response?.error ?? "无法启动截图识别，请先打开一个普通网页。";
    return;
  }

  window.close();
}

async function submitQuestion(): Promise<void> {
  if (submitting.value) return;
  const text = question.value.trim();
  if (!text) {
    questionInput.value?.focus();
    return;
  }

  submitting.value = true;
  submitError.value = "";
  const response = (await chrome.runtime.sendMessage({
    type: "yunai:openAssistant",
    payload: {
      source: "toolbar",
      mode: "chat",
      initialQuestion: text,
      autoSubmit: true,
      preferActiveSelection: false,
      includePageContext: false,
      contextFiles: contextFiles.value
    }
  } satisfies RuntimeMessage).catch(() => null)) as { ok?: boolean; error?: string } | null;
  submitting.value = false;

  if (!response?.ok) {
    if (currentWindowId !== undefined && typeof chrome.sidePanel?.open === "function") {
      openSidePanel(undefined, { question: text, contextFiles: contextFiles.value, autoSubmit: true });
      return;
    }
    submitError.value = response?.error ?? "发送失败，请先打开一个普通网页。";
    return;
  }

  askDraft.value = "";
  question.value = "";
  contextFiles.value = [];
  await Promise.all([saveAskDraft(""), savePopupContextFiles([])]);
  window.close();
}

function autoResizeQuestion(): void {
  const textarea = questionInput.value;
  if (!textarea) {
    return;
  }
  textarea.style.height = "auto";
  textarea.style.height = `${Math.min(textarea.scrollHeight, 104)}px`;
  textarea.style.overflowY = textarea.scrollHeight > 104 ? "auto" : "hidden";
}

async function searchNavigation(query: string): Promise<void> {
  if (inputMode.value !== "search" || !query.trim()) return;
  const requestId = ++searchRequestId;
  searchResults.value = [];
  searchError.value = "";
  activeResultIndex.value = -1;
  pendingSearchCount.value = 3;
  const errors: string[] = [];

  await Promise.all(
    (["local", "bookmarks", "history"] as const).map(async (scope) => {
      const response = (await (typeof chrome !== "undefined" && chrome.runtime?.sendMessage
        ? chrome.runtime.sendMessage({
          type: "yunai:searchNavigation",
          payload: { query, scope }
        } satisfies RuntimeMessage)
        : Promise.resolve({ ok: false, error: "请在 Chrome 扩展中使用资料搜索。" }))
        .catch(() => ({ ok: false, error: "搜索暂时不可用。" }))) as {
        ok: boolean;
        results?: NavigationSearchResult[];
        error?: string;
      };
      if (requestId !== searchRequestId) return;
      if (response.ok) {
        const incoming = response.results ?? [];
        const activeId = flatResults.value[activeResultIndex.value]?.id;
        const byId = new Map([...searchResults.value, ...incoming].map((item) => [item.id, item]));
        searchResults.value = [...byId.values()];
        if (activeId) {
          activeResultIndex.value = flatResults.value.findIndex((item) => item.id === activeId);
        }
      } else {
        errors.push(response.error ?? "搜索失败，请稍后重试。");
      }
      pendingSearchCount.value -= 1;
      searching.value = pendingSearchCount.value > 0;
    })
  );

  if (requestId !== searchRequestId) return;
  searchError.value = searchResults.value.length ? "" : errors[0] ?? "";
}

function scrollActiveSearchResultIntoView(): void {
  void nextTick(() => {
    document.querySelector<HTMLElement>(".search-item.is-active")?.scrollIntoView?.({ block: "nearest" });
  });
}

function handleCommandKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return;
  if (inputMode.value === "search" && event.key === "Enter" && (event.ctrlKey || event.metaKey) && flatResults.value.length) {
    event.preventDefault();
    void useSearchResultAsContext(flatResults.value[activeResultIndex.value] ?? flatResults.value[0]);
    return;
  }
  if (inputMode.value === "search" && event.key === "ArrowDown" && flatResults.value.length) {
    event.preventDefault();
    activeResultIndex.value = (activeResultIndex.value + 1) % flatResults.value.length;
    scrollActiveSearchResultIntoView();
    return;
  }
  if (inputMode.value === "search" && event.key === "ArrowUp" && flatResults.value.length) {
    event.preventDefault();
    activeResultIndex.value =
      activeResultIndex.value <= 0 ? flatResults.value.length - 1 : activeResultIndex.value - 1;
    scrollActiveSearchResultIntoView();
    return;
  }
  if (inputMode.value === "search" && event.key === "Escape" && question.value) {
    event.preventDefault();
    searchRequestId += 1;
    searchResults.value = [];
    activeResultIndex.value = -1;
    searching.value = false;
    searchDismissed.value = true;
    return;
  }
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    const active = flatResults.value[activeResultIndex.value];
    if (inputMode.value === "search") {
      if (active) void openSearchResult(active);
      else if (flatResults.value.length) void openSearchResult(flatResults.value[0]);
    } else {
      void submitQuestion();
    }
  }
}

function chooseInputMode(mode: "ask" | "search"): void {
  if (mode === inputMode.value) {
    questionInput.value?.focus();
    return;
  }
  if (inputMode.value === "ask") askDraft.value = question.value;
  else searchDraft.value = question.value;
  inputMode.value = mode;
  question.value = mode === "ask" ? askDraft.value : searchDraft.value;
  searchDismissed.value = false;
  searchResults.value = [];
  searching.value = false;
  window.clearTimeout(searchTimer);
  questionInput.value?.focus();
}

function useAskTemplate(prompt: string): void {
  chooseInputMode("ask");
  question.value = prompt;
  questionInput.value?.focus();
  window.setTimeout(() => {
    const textarea = questionInput.value;
    if (!textarea) return;
    textarea.setSelectionRange(textarea.value.length, textarea.value.length);
    autoResizeQuestion();
  }, 0);
}

function chooseSourceFilter(source: NavigationSearchSource | "all"): void {
  sourceFilter.value = source;
  activeResultIndex.value = -1;
}

function getFlatIndex(item: NavigationSearchResult): number {
  return resultIndexById.value.get(item.id) ?? -1;
}

function canUseSearchResultAsContext(item: NavigationSearchResult): boolean {
  return item.source === "localFile" && Boolean(item.excerpt?.trim());
}

async function useSearchResultAsContext(item: NavigationSearchResult): Promise<void> {
  if (!canUseSearchResultAsContext(item) || contextFiles.value.some((file) => file.id === item.id)) return;
  contextFiles.value.push({
    id: item.id,
    name: item.title,
    extension: item.extension,
    content: item.excerpt!.trim()
  });
  await savePopupContextFiles(contextFiles.value);
  searchError.value = "";
  questionInput.value?.focus();
}

function removeContextFile(id: string): void {
  contextFiles.value = contextFiles.value.filter((file) => file.id !== id);
  void savePopupContextFiles(contextFiles.value);
}

function clearContextFiles(): void {
  contextFiles.value = [];
  void savePopupContextFiles([]);
}

function isContextFileSelected(id: string): boolean {
  return contextFiles.value.some((file) => file.id === id);
}

async function resumeRecentTask(task: RecentTask): Promise<void> {
  if (submitting.value) return;
  submitting.value = true;
  submitError.value = "";
  const response = (await chrome.runtime.sendMessage({
    type: "yunai:openAssistant",
    payload: {
      source: "toolbar",
      mode: "explore",
      selectedText: task.sourceText,
      autoRunAction: task.action
    }
  } satisfies RuntimeMessage).catch(() => null)) as { ok?: boolean; error?: string } | null;
  submitting.value = false;
  if (!response?.ok) {
    submitError.value = response?.error ?? "无法继续最近任务。";
    return;
  }
  window.close();
}

function formatTaskAction(action: RecentTask["action"]): string {
  return ({ explain: "解释", summarize: "总结", translate: "翻译", expand: "扩写", condense: "缩写", custom: "提问" })[
    action
  ];
}

function formatTaskTime(createdAt: number): string {
  const minutes = Math.max(0, Math.floor((Date.now() - createdAt) / 60_000));
  if (minutes < 1) return "刚刚";
  if (minutes < 60) return `${minutes} 分钟前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} 小时前`;
  return `${Math.floor(hours / 24)} 天前`;
}

async function openSearchResult(item: NavigationSearchResult): Promise<void> {
  searchError.value = "";
  const response = (await chrome.runtime.sendMessage({
    type: "yunai:openSearchResult",
    payload: {
      url: item.directoryUrl ?? item.url,
      source: item.source,
      title: item.title
    }
  } satisfies RuntimeMessage).catch(() => ({ ok: false, error: "打开失败，请重试。" }))) as { ok: boolean; error?: string };

  if (!response.ok) {
    searchError.value = response.error ?? "打开结果失败。";
    return;
  }

  window.close();
}

function formatSource(source: NavigationSearchSource): string {
  if (source === "history") {
    return "历史";
  }

  if (source === "bookmark") {
    return "书签";
  }

  if (source === "localFile") {
    return "文件";
  }

  return "URL";
}
</script>

<template>
  <main class="popup-shell">
    <header class="popup-header">
      <span class="popup-brand-emblem yunai-brand-emblem" aria-hidden="true">
        <svg width="22" height="22" viewBox="0 0 128 128" fill="none">
          <path d="M59 34L66.5 56.5L89 64L66.5 71.5L59 94L51.5 71.5L29 64L51.5 56.5L59 34Z" stroke="currentColor" stroke-width="8" stroke-linejoin="round"/>
          <path d="M84 30V46M76 38H92" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>
        </svg>
      </span>
      <div class="brand-copy">
        <p>企业网页工作助手</p>
        <h1>芋艿</h1>
      </div>
      <div class="header-actions">
        <button type="button" title="浏览器侧栏" aria-label="打开浏览器侧栏" @click="openSidePanel()"><PanelRight :size="18" /></button>
        <button v-if="!historyOpen" type="button" title="历史对话" aria-label="查看历史对话" @click="openHistory">
          <History :size="18" />
        </button>
        <button type="button" title="设置" aria-label="打开设置" @click="openOptions">
          <Settings :size="18" />
        </button>
      </div>
    </header>
    <p v-if="desktopConnection" class="desktop-connection" role="status">{{ desktopConnection }}</p>
    <button v-if="unreadMonitorNotices > 0 && !historyOpen" type="button" class="monitor-notice-banner" @click="openPageTools('monitor')">
      <Bell :size="14" />
      <span>状态关注有 {{ unreadMonitorNotices }} 条未读变化</span>
      <strong>查看 ↗</strong>
    </button>

    <template v-if="!historyOpen">
    <section class="context-strip" aria-label="当前上下文">
      <span class="context-chip"><Sparkles :size="13" />{{ contextLabel }}</span>
      <div class="context-strip-right">
        <button type="button" class="theme-pill" :aria-expanded="themeOpen" aria-label="切换主题模板" @click="themeOpen = !themeOpen">
          <Palette :size="12" />{{ currentStyleLabel }}
        </button>
        <span class="privacy-chip">{{ contextFiles.some(file => file.sourceUrl) ? '仅已选网页' : '不读取网页' }}</span>
      </div>
    </section>
    <section v-if="themeOpen" class="popup-theme-panel" aria-label="外观与主题">
      <div class="popup-theme-row">
        <span>主题</span>
        <div class="yunai-seg" role="group" aria-label="选择主题模板">
          <button v-for="item in THEME_STYLE_OPTIONS" :key="item.id" type="button" :class="{ 'is-active': appearance.style === item.id }" :aria-pressed="appearance.style === item.id" @click="changePopupStyle(item.id)">{{ item.label }}</button>
        </div>
      </div>
      <div class="popup-theme-row">
        <span>深色模式</span>
        <div class="yunai-mode-switch" role="radiogroup" aria-label="深色模式">
          <button v-for="mode in THEME_MODE_OPTIONS" :key="mode.id" type="button" role="radio" :class="{ 'is-active': appearance.mode === mode.id }" :aria-checked="appearance.mode === mode.id" @click="changePopupMode(mode.id)"><span class="yunai-mode-dot" aria-hidden="true"></span>{{ mode.label }}</button>
        </div>
      </div>
    </section>

    <p v-if="serviceLabel" class="command-hint" role="status">本次服务：{{ serviceLabel }}</p>
    <div v-if="serviceWarning" class="service-setup-banner" role="status">
      <span>{{ serviceWarning }}</span>
      <div>
        <button type="button" @click="openOptions">前往设置</button>
        <button type="button" @click="enableDemoModeQuickly">离线示例</button>
      </div>
    </div>
    <section class="command-section">
      <div class="input-mode-toolbar">
        <div class="input-mode-switch" role="group" aria-label="输入用途">
          <button type="button" :class="{ 'is-active': inputMode === 'ask' }" :aria-pressed="inputMode === 'ask'" @click="chooseInputMode('ask')">提问</button>
          <button type="button" :class="{ 'is-active': inputMode === 'search' }" :aria-pressed="inputMode === 'search'" @click="chooseInputMode('search')">找资料</button>
        </div>
        <button type="button" class="sidepanel-material-trigger" @click="openSidePanelWithDraft(false)">在侧栏添加网页或图片<span aria-hidden="true">↗</span></button>
      </div>
      <div v-if="contextFiles.length" class="context-files" role="region" aria-label="已添加的文件">
        <div class="context-files-heading">
          <strong>已选资料 · {{ contextFiles.length }}</strong>
          <button type="button" @click="clearContextFiles">清空</button>
        </div>
        <article v-for="file in contextFiles" :key="file.id" class="context-file-card">
          <span class="context-file-icon"><FileText :size="18" /></span>
          <span class="context-file-copy">
            <strong :title="file.name">{{ file.name }}</strong>
            <small>{{ file.sourceUrl || file.extension?.replace('.', '').toUpperCase() || '网页资料' }}</small>
            <small>读取 {{ file.content.length }} 字，本次发送 {{ includedContextCharacters(contextFiles, file.id) }} 字{{ file.captureLimited ? '；采集已达上限' : '' }}</small>
            <details><summary>查看发送正文</summary><pre class="context-material-preview">{{ file.content.trim().slice(0, includedContextCharacters(contextFiles, file.id)) || '本项超出材料总上限，未发送；请移除前面的材料后重试。' }}</pre></details>
          </span>
          <button type="button" :aria-label="`移除 ${file.name}`" @click="removeContextFile(file.id)">
            <X :size="15" />
          </button>
        </article>
      </div>
      <p v-if="contextFiles.length" class="command-hint">{{ describeAssistantContext("", contextFiles) }}</p>
      <div class="command-input-row">
        <textarea
          ref="questionInput"
          v-model="question"
          rows="1"
          aria-label="提问、搜索或执行动作"
          :placeholder="inputMode === 'ask' ? '输入问题…' : '搜索文件、书签、快捷方式和历史…'"
          :disabled="submitting"
          @input="autoResizeQuestion"
          @keydown="handleCommandKeydown"
        ></textarea>
        <button type="button" :title="inputMode === 'ask' ? '发送' : '打开当前搜索结果'" :aria-label="inputMode === 'ask' ? '发送' : '打开当前搜索结果'" :disabled="submitting || (inputMode === 'search' && !flatResults.length)" @click="inputMode === 'ask' ? submitQuestion() : openSearchResult(flatResults[activeResultIndex] ?? flatResults[0])">
          <Send v-if="inputMode === 'ask'" :size="20" />
          <FileSearch v-else :size="20" />
        </button>
      </div>
      <p class="command-hint">
        {{ inputMode === 'ask' ? 'Enter 提问 · Shift+Enter 换行' : 'Enter 打开结果 · ⌘/Ctrl+Enter 加入上下文 · Esc 收起' }}
      </p>
      <div v-if="inputMode === 'search' && question && !searchDismissed" class="search-results" role="region" aria-label="搜索结果">
        <div v-if="groupedResults.length" class="source-filters" role="group" aria-label="结果来源">
          <button type="button" :class="{ 'is-active': sourceFilter === 'all' }" @click="chooseSourceFilter('all')">全部 {{ searchResults.length }}</button>
          <button v-for="group in groupedResults" :key="group.source" type="button" :class="{ 'is-active': sourceFilter === group.source }" @click="chooseSourceFilter(group.source)">{{ group.label }} {{ group.results.length }}</button>
        </div>
        <p v-if="searchError" class="search-empty is-error" role="alert"><span>{{ searchError }}</span><button type="button" @click="searchNavigation(question.trim())">重试</button></p>
        <p v-else-if="searching && visibleGroups.length === 0" class="search-empty">正在搜索资料…</p>
        <p v-else-if="visibleGroups.length === 0" class="search-empty">没有匹配结果。试试更短的关键词，或切换“全部”。</p>
        <div v-for="group in visibleGroups" :key="group.source" class="search-group">
          <h3 class="search-group-title">{{ group.label }}</h3>
          <div v-for="item in group.results" :key="item.id" class="search-item-row">
            <button
              type="button"
              class="search-item"
              :class="{ 'is-active': getFlatIndex(item) === activeResultIndex }"
              :aria-current="getFlatIndex(item) === activeResultIndex ? 'true' : undefined"
              @mouseenter="activeResultIndex = getFlatIndex(item)"
              @click="openSearchResult(item)"
            >
              <span class="search-title" :title="item.title">{{ item.title }}</span>
              <span class="search-url" :title="item.subtitle || item.url">{{ item.subtitle || item.url }}</span>
              <span v-if="item.source === 'localFile' && item.extension" class="search-file-meta">
                <FileText :size="13" />
                {{ item.extension }} · 打开所在目录
              </span>
              <span class="search-source">{{ formatSource(item.source) }}</span>
            </button>
            <button
              v-if="canUseSearchResultAsContext(item)"
              type="button"
              class="search-context-action"
              :class="{ 'is-selected': isContextFileSelected(item.id) }"
              :aria-label="isContextFileSelected(item.id) ? `${item.title}已加入上下文` : `将${item.title}加入上下文`"
              :disabled="isContextFileSelected(item.id)"
              @click="useSearchResultAsContext(item)"
            >
              {{ isContextFileSelected(item.id) ? "已加入" : "加入上下文" }}
            </button>
          </div>
        </div>
        <p v-if="searching && groupedResults.length" class="search-progress" role="status">仍在查找其他来源…</p>
      </div>
    </section>

    <section v-if="inputMode === 'ask' && !question" class="ask-templates" aria-label="快捷提问模板">
      <span>快捷提问</span>
      <button v-for="template in askTemplates" :key="template.label" type="button" @click="useAskTemplate(template.prompt)">{{ template.label }}</button>
    </section>

    <section v-if="!question && recentTasks.length" class="recent-section" aria-label="最近任务">
      <div class="recent-heading">
        <span><Clock3 :size="14" />最近任务</span>
        <button v-if="recentTasks.length > 3" type="button" class="recent-toggle" @click="showAllRecent = !showAllRecent">{{ showAllRecent ? '收起' : `查看全部 ${recentTasks.length} 条` }}</button>
        <small v-else>仅当前会话</small>
      </div>
      <button v-for="task in visibleRecentTasks" :key="task.id" type="button" :disabled="submitting" :title="`重新执行${formatTaskAction(task.action)} · ${formatTaskTime(task.createdAt)}`" @click="resumeRecentTask(task)">
        <span>重新{{ formatTaskAction(task.action) }} · {{ task.title }}</span>
        <small>{{ task.sourceText.slice(0, 42) }}</small>
        <small>{{ formatTaskTime(task.createdAt) }}</small>
      </button>
    </section>

    <section class="quick-actions">
      <button
        type="button"
        :disabled="submitting"
        @click="openCurrentPageAssistant('chat', '请总结当前页面，并列出关键结论与下一步建议。', false, true)"
      >
        <Sparkles :size="18" />
        总结当前页
      </button>
      <button type="button" :disabled="submitting" @click="startScreenshotRecognition">
        <Camera :size="18" />
        截图识别
      </button>
      <button type="button" :disabled="submitting" @click="openPageTools()">
        <Wrench :size="18" />
        网页工具
      </button>
    </section>
    <p v-if="submitting" class="popup-progress" role="status">正在打开助手…</p>
    <p v-if="submitError" class="popup-error" role="alert">{{ submitError }}</p>
    </template>
    <section v-else class="history-view" aria-label="历史对话">
      <div class="history-heading">
        <button type="button" class="history-back" :aria-label="previewRecord ? '返回历史列表' : '返回首页'" @click="previewRecord ? previewRecord = null : historyOpen = false"><ArrowLeft :size="16" /> 返回</button>
        <div><h2>{{ previewRecord ? '对话预览' : '历史对话' }}</h2><p>{{ previewRecord ? '查看全文或继续对话' : '本地保存的完整多轮记录' }}</p></div>
      </div>
      <template v-if="!previewRecord">
      <label class="history-field">
        <span>关键词</span>
        <input v-model="historyKeyword" type="search" placeholder="搜索问题与回答内容" aria-label="搜索历史对话关键词" />
      </label>
      <div class="history-presets" role="group" aria-label="快捷时间范围">
        <button type="button" @click="setHistoryRange(null)">全部时间</button>
        <button type="button" @click="setHistoryRange(1)">今天</button>
        <button type="button" @click="setHistoryRange(7)">近 7 天</button>
        <button type="button" @click="setHistoryRange(30)">近 30 天</button>
      </div>
      <div class="history-filters">
        <label class="history-field"><span>开始日期</span><input v-model="historyFrom" type="date" aria-label="历史对话开始日期" /></label>
        <label class="history-field"><span>结束日期</span><input v-model="historyTo" type="date" aria-label="历史对话结束日期" /></label>
      </div>
      <label class="history-field history-sort"><span>时间依据</span><select v-model="historySort" aria-label="历史对话时间依据"><option value="updatedAt">最近更新</option><option value="createdAt">创建时间</option></select></label>
      <div class="history-toggles">
        <label><input v-model="historyFavoriteOnly" type="checkbox" />只看收藏</label>
        <label><input v-model="historyArchivedOnly" type="checkbox" />已归档</label>
      </div>
      <p v-if="historyError" class="history-feedback is-error" role="alert">{{ historyError }} <button type="button" @click="loadHistory(false)">重试</button></p>
      <p v-else-if="historyLoading && !historyItems.length" class="history-feedback" role="status">正在读取历史对话…</p>
      <p v-else-if="!historyItems.length" class="history-feedback">没有匹配的对话。可以调整关键词或日期。</p>
      <div v-if="historyItems.length" class="history-list">
        <article v-for="item in historyItems" :key="item.id" class="history-card">
          <button type="button" class="history-card-main" :disabled="previewLoading" :aria-label="`预览对话：${item.title}`" @click="openHistoryPreview(item)">
            <strong>{{ item.title }}</strong>
            <span class="history-snippet">{{ item.snippet }}</span>
            <small>{{ formatHistoryTime(historySort === 'createdAt' ? item.createdAt : item.updatedAt) }} · {{ item.turnCount }} 轮回复</small>
          </button>
          <button type="button" class="history-star" :disabled="historyActionBusy" :aria-label="item.favorite ? '取消收藏' : '收藏对话'" :title="item.favorite ? '取消收藏' : '收藏对话'" @click="updateHistory(item.id, { type: 'favorite', favorite: !item.favorite })"><Star :size="16" :fill="item.favorite ? 'currentColor' : 'none'" /></button>
        </article>
      </div>
      <button v-if="historyHasMore" type="button" class="history-more" :disabled="historyLoading" @click="loadHistory(true)">{{ historyLoading ? '正在加载…' : '加载更多' }}</button>
      </template>
      <template v-else>
        <p v-if="historyError" class="history-feedback is-error" role="alert">{{ historyError }}</p>
        <div class="history-preview-title">
          <template v-if="editingTitle">
            <input v-model="editedTitle" type="text" maxlength="80" aria-label="对话名称" @keydown.enter="saveHistoryTitle" />
            <button type="button" :disabled="historyActionBusy" @click="saveHistoryTitle">保存</button>
          </template>
          <template v-else>
            <strong>{{ previewRecord.title }}</strong>
            <button type="button" title="重命名" aria-label="重命名对话" @click="editingTitle = true"><Pencil :size="15" /></button>
          </template>
        </div>
        <p class="history-preview-meta">创建 {{ formatHistoryTime(previewRecord.createdAt) }} · {{ previewRecord.messages.length }} 条消息</p>
        <div class="history-preview-messages" role="region" aria-label="完整对话内容">
          <article v-for="message in previewRecord.messages" :key="message.id" class="history-preview-message" :class="message.role" :aria-label="message.role === 'user' ? '我的消息' : '芋艿回复'">
            <p>{{ message.content || '（无内容）' }}</p>
            <small v-if="message.imageName">图片：{{ message.imageName }}（原图未保存，继续分析图片时需重新选择）</small>
            <time v-if="messageTimestamp(message)" :datetime="messageTimestamp(message)?.iso">{{ messageTimestamp(message)?.label }}</time>
          </article>
        </div>
        <button type="button" class="history-continue" :disabled="submitting" @click="resumeHistory(previewRecord)">继续对话</button>
        <div class="history-preview-actions">
          <button type="button" @click="copyHistoryTranscript"><Copy :size="14" />复制全文</button>
          <button type="button" @click="exportHistoryTranscript"><Download :size="14" />导出 Markdown</button>
          <button type="button" :disabled="historyActionBusy" @click="updateHistory(previewRecord.id, { type: 'favorite', favorite: !previewRecord.favorite })"><Star :size="14" />{{ previewRecord.favorite ? '取消收藏' : '收藏' }}</button>
          <button type="button" :disabled="historyActionBusy" @click="updateHistory(previewRecord.id, { type: previewRecord.archivedAt ? 'restore' : 'archive' })"><RotateCcw v-if="previewRecord.archivedAt" :size="14" /><Archive v-else :size="14" />{{ previewRecord.archivedAt ? '恢复' : '归档' }}</button>
          <button type="button" class="danger-action" :disabled="historyActionBusy" @click="updateHistory(previewRecord.id, { type: 'delete' })"><Trash2 :size="14" />删除</button>
        </div>
      </template>
      <p v-if="previewLoading" class="history-feedback" role="status">正在读取对话…</p>
      <p v-if="historyFeedback" class="history-feedback" role="status">{{ historyFeedback }}</p>
      <p v-if="submitting" class="popup-progress" role="status">正在继续对话…</p>
    </section>
  </main>
</template>
