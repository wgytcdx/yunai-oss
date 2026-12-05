<script setup lang="ts">
import { computed, nextTick, watch, onBeforeUnmount, onMounted, ref } from "vue";
import { History, Palette, Plus, Settings, Send, Square, Trash2, RotateCcw } from "lucide-vue-next";
import Message from "./Message.vue";
import MaterialPicker from "../popup/MaterialPicker.vue";
import { emptyConversation, sidePanelMaterialLimit, sidePanelRequest } from "./conversation";
import { sidePanelDraftKey, type SidePanelDraft } from "../shared/browserEntry";
import { getSettings, isDomainExcluded, mergeSettings, saveSettings, YUNAI_SETTINGS_KEY } from "../shared/settings";
import { applyThemeToElement, THEME_MODE_OPTIONS, THEME_STYLE_OPTIONS } from "../shared/theme";
import { getSelectedServiceLabel, getSelectedServiceDisplayEndpoint, getServiceReadiness } from "../shared/aiService";
import { isDesktopPaired } from "../shared/desktopBridge";
import { imageRecipient, imageServiceError, validateImageRequest } from "../shared/materialContext";
import { buildAssistantFileContext, describeAssistantContext, includedContextCharacters } from "../shared/assistantContext";
import { deriveConversationTitle, formatConversationTranscript, type ConversationRecord, type ConversationSearchItem, type ConversationSearchPage, type SaveConversationResult } from "../shared/conversationHistory";
import { mergeToolEvent } from "../shared/dshProcess";
import { mergeDshInteractionBatch } from "../shared/dshInteraction";
import { appendStreamFailure, takeUnicodePrefix } from "../shared/streamRender";
import { redactUrl } from "../shared/intranet/logRedact";
import { listBuiltInSkills, resolveBuiltInSkillCommand, type BuiltInSkillDefinition, type ResolvedSkillCommand, type SkillExecutionResponse } from "../shared/skills";
import { loadStoredUserSkills, YUNAI_USER_SKILLS_KEY } from "../shared/userSkills";
import { filterSkillMentions, getSkillMentionRange, insertSkillMention } from "../shared/skillMention";
import type { AIStreamPortMessage, AssistantContextFile, AssistantContextImage, DshAnswer, RuntimeMessage, SelectionAction, ThemeMode, ThemeStyle } from "../shared/types";

const themeOpen = ref(false);
const currentStyleLabel = computed(() => THEME_STYLE_OPTIONS.find((item) => item.id === settings.value.appearance.style)?.label ?? "Antigravity");

async function changeSidePanelTheme(patch: { style?: ThemeStyle; mode?: ThemeMode }): Promise<void> {
  const latest = await getSettings();
  const nextAppearance = { ...latest.appearance, ...patch };
  applyThemeToElement(document.documentElement, nextAppearance);
  await saveSettings({ ...latest, appearance: nextAppearance });
  settings.value = { ...latest, appearance: nextAppearance };
}

const record = ref(emptyConversation());
const question = ref("");
const material = ref("");
const contextFiles = ref<AssistantContextFile[]>([]);
const allContextFiles = computed(() => contextFiles.value.length && material.value.trim()
  ? [{ id: "manual-material", name: sourceTitle.value || "手动材料", content: material.value, sourceUrl: sourceUrl.value || undefined }, ...contextFiles.value]
  : contextFiles.value);
const contextImage = ref<AssistantContextImage>();
const imageConfirmed = ref(false);
const materialBusy = ref(false);
const materialsExpanded = ref(false);
watch(() => contextFiles.value.length, (len, prev) => {
  if (len > prev && !record.value.messages.length) materialsExpanded.value = true;
});
const activeMaterialLimit = ref(12000);
const materialLimit = computed(() => busy.value ? activeMaterialLimit.value : sidePanelMaterialLimit(record.value));
const dshConversation = computed(() => settings.value.serviceMode === "dsh" && record.value.messages.length > 0);
const materialSummary = computed(() => [
  contextFiles.value.length ? `已选资料 · ${contextFiles.value.length}` : "",
  contextImage.value ? `图片：${contextImage.value.name}` : record.value.messages.some(message => message.imageName) ? "图片需重新选择" : ""
].filter(Boolean).join(" · ") || "添加网页或图片");
const desktopPaired = ref(false);
const imageError = computed(() => imageServiceError(settings.value, desktopPaired.value));
const hasMaterial = computed(() => Boolean(material.value.trim() || contextFiles.value.length || contextImage.value));
const sourceTitle = ref("");
const sourceUrl = ref("");
const materialNotice = ref("");
const action = ref<SelectionAction>("custom");
const actions: Array<{ id: SelectionAction; label: string }> = [
  { id: "custom", label: "提问" }, { id: "summarize", label: "总结" }, { id: "explain", label: "解释" },
  { id: "translate", label: "翻译" }, { id: "expand", label: "扩写" }, { id: "condense", label: "缩写" }
];
const settings = ref(mergeSettings());
const serviceLabel = ref("");
const serviceWarning = computed(() => {
  if (!ready.value) return "";
  const readiness = getServiceReadiness(settings.value, desktopPaired.value);
  return readiness.ready ? "" : readiness.message;
});
const streamStatusText = ref("");
const ready = ref(false);
const busy = ref(false);
const stopping = ref(false);
const readingPage = ref(false);
const switching = ref(false);
const error = ref("");
const saveError = ref("");
const notice = ref("");
const pendingDraft = ref<SidePanelDraft | null>(null);
const historyOpen = ref(false);
watch(historyOpen, async open => {
  await nextTick();
  document.querySelector<HTMLElement>(open ? ".history-toolbar button" : "[data-history-trigger]")?.focus();
});
const historyKeyword = ref("");
const historyFavoriteOnly = ref(false);
const historyArchivedOnly = ref(false);
const historyItems = ref<ConversationSearchItem[]>([]);
const historyMore = ref(false);
const historyLoading = ref(false);
watch([historyFavoriteOnly, historyArchivedOnly], () => {
  if (historyOpen.value) void loadHistory(false);
});
const questionInput = ref<HTMLTextAreaElement | null>(null);
const transcript = ref<HTMLElement | null>(null);
const followBottom = ref(true);
const userSkills = ref<BuiltInSkillDefinition[]>([]);
const skillMenuVisible = ref(false);
const skillCandidates = ref<BuiltInSkillDefinition[]>([]);
const skillActiveIndex = ref(0);
const skillConfirmBox = ref<HTMLElement | null>(null);
const pendingSkillConfirm = ref<{ command: ResolvedSkillCommand; tabId?: number; targetOrigin: string; targetTitle: string; resolve: (confirmed: boolean) => void } | null>(null);
watch(pendingSkillConfirm, (current) => {
  if (!current) return;
  void nextTick(() => skillConfirmBox.value?.querySelector<HTMLButtonElement>("button.primary, button")?.focus());
});
const inputSummary = computed(() => describeAssistantContext(material.value || question.value, allContextFiles.value));
let windowId = -1;
let port: chrome.runtime.Port | null = null;
let activeMessageId = "";
let startedAt = 0;
let saveTimer = 0;
let saveQueue = Promise.resolve(true);
let historyRequestId = 0;
let disposed = false;
let sendToken = 0;
let pendingStreamText = "";
let streamFlushTimer = 0;

async function refreshSettings(): Promise<void> {
  settings.value = await getSettings();
  const paired = await isDesktopPaired();
  desktopPaired.value = paired;
  serviceLabel.value = paired
    ? settings.value.serviceMode === "dsh" ? "Windows 配对暂不支持 DSH，请先在设置中断开配对" : `Windows 桌面版 · ${getSelectedServiceLabel(settings.value)}`
    : getSelectedServiceLabel(settings.value);
}

onMounted(async () => {
  try {
    if (typeof chrome === "undefined" || !chrome.storage?.local) throw new Error("请从浏览器扩展打开芋艿侧栏。");
    await refreshSettings();
    userSkills.value = await loadStoredUserSkills().catch(() => []);
    const requestedWindow = new URLSearchParams(location.search).get("windowId");
    windowId = requestedWindow ? Number(requestedWindow) : (await chrome.windows.getCurrent()).id ?? -1;
    chrome.storage.onChanged.addListener(onStorageChanged);
    const key = sidePanelDraftKey(windowId);
    ready.value = true;
    receiveDraft((await chrome.storage.session.get(key))[key]);
    const conversationId = new URLSearchParams(location.search).get("conversationId");
    if (conversationId) await openConversation(conversationId);
    questionInput.value?.focus();
  } catch (cause) { error.value = errorText(cause); }
  window.addEventListener("keydown", onGlobalKeydown);
  window.addEventListener("pagehide", dispose);
});

function onStorageChanged(changes: Record<string, chrome.storage.StorageChange>, area: string): void {
  if (area === "session" && changes[sidePanelDraftKey(windowId)]) receiveDraft(changes[sidePanelDraftKey(windowId)].newValue);
  if (area === "local" && changes[YUNAI_SETTINGS_KEY]) void refreshSettings().catch((cause) => { error.value = errorText(cause); });
  if (area === "local" && changes[YUNAI_USER_SKILLS_KEY]) void loadStoredUserSkills().then((items) => { userSkills.value = items; }).catch(() => undefined);
}
function receiveDraft(value: unknown): void {
  const draft = value as SidePanelDraft | undefined;
  if (!draft || typeof draft.text !== "string" || !actions.some((item) => item.id === draft.action)) return;
  pendingDraft.value = draft;
  if ((draft.conversationId || draft.fromPopup) && ready.value && !busy.value && !switching.value && !materialBusy.value) {
    void useDraft(draft.autoSubmit === true);
  }
}
async function useDraft(autoSubmit = false): Promise<void> {
  const draft = pendingDraft.value;
  if (!draft || busy.value || switching.value || readingPage.value || materialBusy.value) return;
  if (draft.conversationId) {
    if (await openConversation(draft.conversationId)) await dismissDraft(draft.id);
    return;
  }
  if (!await newConversation()) return;
  if (draft.fromPopup) {
    question.value = draft.question ?? "";
    contextFiles.value = Array.isArray(draft.contextFiles) ? draft.contextFiles.map((file) => ({ ...file })) : [];
    action.value = draft.action;
    await dismissDraft(draft.id);
    if (autoSubmit && (question.value.trim() || contextFiles.value.length)) {
      await send();
    } else {
      questionInput.value?.focus();
    }
    return;
  }
  material.value = draft.text;
  sourceTitle.value = draft.title;
  sourceUrl.value = draft.url;
  action.value = draft.action;
  materialNotice.value = draft.truncated ? "选区超过上限，仅保留前 64000 字。" : "";
  await dismissDraft(draft.id);
  if (autoSubmit && material.value.trim()) {
    await send();
  } else {
    questionInput.value?.focus();
  }
}
async function dismissDraft(draftId = pendingDraft.value?.id): Promise<void> {
  if (!draftId) return;
  try {
    const response = await chrome.runtime.sendMessage({ type: "yunai:consumeSidePanelDraft", windowId, draftId }) as { ok?: boolean; error?: string };
    if (!response?.ok) throw new Error(response?.error || "无法更新选区草稿");
    if (pendingDraft.value?.id === draftId) pendingDraft.value = null;
  } catch (cause) { error.value = errorText(cause); }
}
function errorText(cause: unknown): string { return cause instanceof Error ? cause.message : "操作失败，请重试。"; }

function refreshSkillMenu(): void {
  const input = questionInput.value;
  const caret = input?.selectionStart ?? question.value.length;
  const range = getSkillMentionRange(question.value, caret);
  if (!range) {
    skillMenuVisible.value = false;
    return;
  }
  skillCandidates.value = filterSkillMentions([...listBuiltInSkills(), ...userSkills.value], range.query);
  skillActiveIndex.value = 0;
  skillMenuVisible.value = true;
}

function hideSkillMenu(): void {
  skillMenuVisible.value = false;
}

function selectSkillCandidate(index: number): void {
  const skill = skillCandidates.value[index];
  const input = questionInput.value;
  const caret = input?.selectionStart ?? question.value.length;
  const range = getSkillMentionRange(question.value, caret);
  if (!skill || !range) return;
  const inserted = insertSkillMention(question.value, range, skill.name);
  question.value = inserted.value;
  skillMenuVisible.value = false;
  void nextTick(() => {
    input?.focus();
    input?.setSelectionRange(inserted.caret, inserted.caret);
  });
}

function onQuestionBlur(): void {
  window.setTimeout(() => { hideSkillMenu(); }, 120);
}

function onGlobalKeydown(event: KeyboardEvent): void {
  if (event.key === "Escape" && pendingSkillConfirm.value) {
    event.preventDefault();
    resolveSkillConfirm(false);
  }
}

function onQuestionKeydown(event: KeyboardEvent): void {
  if (event.isComposing || event.keyCode === 229) return;
  if (skillMenuVisible.value) {
    if (event.key === "Escape") {
      event.preventDefault();
      hideSkillMenu();
      return;
    }
    if (skillCandidates.value.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      skillActiveIndex.value = (skillActiveIndex.value + delta + skillCandidates.value.length) % skillCandidates.value.length;
      void nextTick(() => {
        document.querySelector<HTMLElement>(".skill-option.is-active")?.scrollIntoView?.({ block: "nearest" });
      });
      return;
    }
    if (skillCandidates.value.length && (event.key === "Enter" || event.key === "Tab") && !event.ctrlKey && !event.metaKey) {
      event.preventDefault();
      selectSkillCandidate(skillActiveIndex.value);
      return;
    }
  }
  if (event.key === "Enter" && (!event.shiftKey || event.ctrlKey || event.metaKey) && !event.altKey) {
    event.preventDefault();
    void send();
  }
}

function resolveSkillConfirm(confirmed: boolean): void {
  const current = pendingSkillConfirm.value;
  pendingSkillConfirm.value = null;
  current?.resolve(confirmed);
  if (!disposed) {
    void nextTick(() => questionInput.value?.focus());
  }
}

async function readPage(): Promise<void> {
  readingPage.value = true; error.value = "";
  try {
    const [tab] = await chrome.tabs.query({ active: true, windowId });
    if (!tab?.id || !/^https?:\/\//u.test(tab.url || "")) throw new Error("此页面不能读取正文。可以粘贴材料，或直接提问。");
    const currentSettings = await getSettings();
    if (isDomainExcluded(new URL(tab.url!).hostname, currentSettings.excludedDomains)) throw new Error("此站点已在设置中排除，未读取正文。");
    const before = await chrome.webNavigation.getFrame({ tabId: tab.id, frameId: 0 });
    if (!before?.documentId || before.url !== tab.url) throw new Error("页面正在切换，请重新读取。");
    const response = await chrome.tabs.sendMessage(tab.id, { type: "yunai:collectFrameText" }, { documentId: before.documentId }) as { text?: string };
    const after = await chrome.webNavigation.getFrame({ tabId: tab.id, frameId: 0 });
    const current = await chrome.tabs.get(tab.id);
    if (current.url !== tab.url || after?.documentId !== before.documentId) throw new Error("页面已刷新或跳转，请重新读取。");
    if (!response?.text?.trim()) throw new Error("未读到正文，请展开内容后重试，或粘贴材料。");
    material.value = response.text.slice(0, 64000);
    sourceTitle.value = tab.title || "当前网页";
    sourceUrl.value = redactUrl(tab.url || "");
    materialNotice.value = `仅包含主页面已显示的可读文字，不含子框架、画布和未展开内容。${response.text.length >= 64000 ? "已达到 64000 字采集上限。" : ""}`;
  } catch (cause) {
    error.value = cause instanceof Error && /Receiving end|Could not establish/u.test(cause.message)
      ? "当前页面不支持读取，或扩展更新后尚未刷新。可以粘贴材料或直接提问。" : errorText(cause);
  } finally { readingPage.value = false; }
}

function persist(): Promise<boolean> {
  window.clearTimeout(saveTimer);
  saveTimer = 0;
  const session = record.value;
  if (!session.messages.length) return Promise.resolve(true);
  session.extensionOnly = true;
  const snapshot = JSON.parse(JSON.stringify(session)) as ConversationRecord;
  saveQueue = saveQueue.then(async () => {
    const response = await chrome.runtime.sendMessage({ type: "yunai:saveConversation", payload: {
      record: { ...snapshot, id: session.id, title: session.title, createdAt: session.createdAt, parentId: session.parentId }, expectedRevision: session.revision
    } } satisfies RuntimeMessage) as { ok?: boolean; result?: SaveConversationResult; error?: string };
    if (!response?.ok || !response.result) throw new Error(response?.error || "保存历史失败");
    if (response.result.forked) { session.parentId = session.id; session.createdAt = Date.now(); session.title += "（续聊）"; notice.value = "这段对话已在另一窗口更新，当前内容已另存为续聊。"; }
    session.id = response.result.id; session.revision = response.result.revision;
    saveError.value = "";
    return true;
  }).catch((cause) => { saveError.value = `历史保存失败：${errorText(cause)}`; return false; });
  return saveQueue;
}
function scheduleSave(): void {
  if (!saveTimer) saveTimer = window.setTimeout(() => { saveTimer = 0; void persist(); }, 1000);
}
async function archiveCurrent(): Promise<void> {
  if (settings.value.serviceMode !== "dsh" || !record.value.dshSessionId || !settings.value.dshService.archivePrevious) return;
  const response = await chrome.runtime.sendMessage({ type: "yunai:dshArchive", payload: { sessionId: record.value.dshSessionId, archived: true } } satisfies RuntimeMessage) as { ok?: boolean; error?: string };
  if (!response?.ok) throw new Error(response?.error || "DSH 会话归档失败，当前对话已保留。");
}
async function newConversation(): Promise<boolean> {
  if (busy.value || switching.value || readingPage.value || materialBusy.value) return false;
  switching.value = true; error.value = "";
  try {
    if (!await persist()) return false;
    await refreshSettings();
    await archiveCurrent();
    record.value = emptyConversation(); question.value = ""; material.value = "";
    contextFiles.value = []; contextImage.value = undefined; imageConfirmed.value = false; materialsExpanded.value = false;
    sourceTitle.value = ""; sourceUrl.value = ""; materialNotice.value = ""; action.value = "custom";
    historyOpen.value = false; notice.value = ""; hideSkillMenu();
    return true;
  } catch (cause) { error.value = errorText(cause); return false; }
  finally { switching.value = false; }
}

async function tryRunSkillCommand(promptText: string): Promise<boolean> {
  const command = resolveBuiltInSkillCommand(promptText, [...listBuiltInSkills(), ...userSkills.value]);
  if (!command) return false;
  hideSkillMenu();
  const [tab] = await chrome.tabs.query({ active: true, ...(windowId >= 0 ? { windowId } : { currentWindow: true }) });
  const pageUrl = tab?.url ?? "";
  if (!tab?.id || !/^https?:\/\//u.test(pageUrl)) {
    error.value = "当前活动标签页不支持执行网页技能，请切换到普通业务页面后再试。";
    return true;
  }
  const targetOrigin = new URL(pageUrl).origin;
  const targetTitle = tab.title || targetOrigin;
  const now = Date.now();
  record.value.messages.push({ id: crypto.randomUUID(), createdAt: now, role: "user", content: promptText, action: "custom", triggerSource: "toolbar", status: "done", sourceText: promptText, kind: "skill" });
  if (record.value.messages.length === 1) {
    record.value.title = deriveConversationTitle(record.value.messages);
    record.value.contextLabel = targetTitle;
    record.value.contextPrivacy = redactUrl(pageUrl);
  }
  question.value = ""; followBottom.value = true; scrollToBottom();

  if (command.skill.requiresConfirmation && (command.operation === "run" || command.operation === "start")) {
    const confirmed = await new Promise<boolean>((resolve) => {
      pendingSkillConfirm.value = { command, tabId: tab.id, targetOrigin, targetTitle, resolve };
    });
    if (disposed) return true;
    if (!confirmed) {
      record.value.messages.push({ id: crypto.randomUUID(), createdAt: Date.now(), completedAt: Date.now(), role: "assistant", content: `已取消执行「${command.skill.name}」。`, action: "custom", triggerSource: "toolbar", status: "done", sourceText: promptText, kind: "skill" });
      void persist(); scrollToBottom();
      return true;
    }
  }

  const assistantId = crypto.randomUUID();
  record.value.messages.push({ id: assistantId, createdAt: Date.now(), role: "assistant", content: "", action: "custom", triggerSource: "toolbar", status: "streaming", sourceText: promptText, kind: "skill" });
  busy.value = true; activeMessageId = assistantId;
  const response = (await chrome.runtime.sendMessage({
    type: "yunai:executeBuiltInSkill",
    payload: { skillId: command.skill.id, operation: command.operation, intervalMinutes: command.intervalMinutes, tabId: tab.id, windowId }
  } satisfies RuntimeMessage).catch((cause: unknown) => ({
    ok: false,
    message: cause instanceof Error ? cause.message : "Skill 执行失败。",
    skillId: command.skill.id,
    operation: command.operation
  }))) as SkillExecutionResponse;
  const target = record.value.messages.find((item) => item.id === assistantId);
  if (target) {
    target.content = response.message;
    target.status = response.ok ? "done" : "error";
    target.completedAt = Date.now();
  }
  busy.value = false; activeMessageId = "";
  void persist(); scrollToBottom();
  return true;
}

async function send(): Promise<void> {
  if (!ready.value || busy.value || switching.value || readingPage.value || materialBusy.value || (!question.value.trim() && (!hasMaterial.value || record.value.messages.length))) return;
  const trimmedQuestion = question.value.trim();
  if (trimmedQuestion && await tryRunSkillCommand(trimmedQuestion)) return;
  hideSkillMenu();
  busy.value = true; error.value = ""; stopping.value = false;
  activeMessageId = ""; pendingStreamText = "";
  window.clearTimeout(streamFlushTimer); streamFlushTimer = 0;
  const token = ++sendToken;
  try {
    await refreshSettings();
    if (token !== sendToken || disposed) return;
    if (contextImage.value) {
      if (!imageConfirmed.value) throw new Error("请先确认图片接收服务，或移除图片。");
      const reason = imageServiceError(settings.value, desktopPaired.value);
      if (reason) throw new Error(reason);
      validateImageRequest(settings.value, contextImage.value);
    }
    if (settings.value.serviceMode !== "dsh") delete record.value.dshSessionId;
    activeMaterialLimit.value = sidePanelMaterialLimit(record.value);
    const request = sidePanelRequest(record.value, question.value || (contextImage.value ? "请分析这张图片。" : ""), material.value, action.value, allContextFiles.value, settings.value.serviceMode === "dsh");
    request.image = contextImage.value;
    request.demoMode = settings.value.demoMode;
    request.promptContext = { title: sourceTitle.value, source: sourceUrl.value || (material.value ? "手动添加材料" : "直接提问") };
    const now = Date.now();
    if (!record.value.messages.length) {
      record.value.baseConversationText = contextFiles.value.length ? buildAssistantFileContext(allContextFiles.value) : material.value || question.value;
      record.value.contextLabel = contextFiles.value.length ? `已选 ${contextFiles.value.length} 项材料` : sourceTitle.value || (material.value ? "手动添加材料" : "直接提问");
      record.value.contextPrivacy = sourceUrl.value;
    }
    const sourceFiles = !dshConversation.value && allContextFiles.value.length ? allContextFiles.value.map((file) => ({ ...file })) : undefined;
    const imageName = contextImage.value?.name;
    record.value.messages.push({ id: crypto.randomUUID(), createdAt: now, role: "user", content: question.value.trim() || `${actions.find((item) => item.id === action.value)?.label}所选材料`, action: request.action, triggerSource: "toolbar", status: "done", sourceText: dshConversation.value ? "" : material.value, sourceFiles, imageName });
    activeMessageId = crypto.randomUUID();
    record.value.messages.push({ id: activeMessageId, createdAt: now, role: "assistant", content: "", action: request.action, triggerSource: "toolbar", status: "streaming", sourceText: request.selectedText, sourceFiles, imageName });
    if (record.value.messages.length === 2) record.value.title = deriveConversationTitle(record.value.messages);
    materialsExpanded.value = false;
    startedAt = now; question.value = ""; action.value = "custom"; followBottom.value = true;
    void persist(); scrollToBottom();
    openStreamPort(request);
  } catch (cause) {
    const message = record.value.messages.find((item) => item.id === activeMessageId);
    if (message?.status === "streaming") finish("error", errorText(cause));
    else { busy.value = false; error.value = errorText(cause); }
  }
}

function openStreamPort(request: ReturnType<typeof sidePanelRequest>): void {
  const currentPort = chrome.runtime.connect({ name: "yunai:streamAction" });
  port = currentPort;
  currentPort.onMessage.addListener((message: AIStreamPortMessage) => { if (port === currentPort) receive(message); });
  currentPort.onDisconnect.addListener(() => {
    if (port !== currentPort) return;
    port = null;
    finish("error", "连接已中断，已保留当前生成的内容。");
  });
  currentPort.postMessage(request);
}

async function regenerate(messageId: string): Promise<void> {
  if (!ready.value || busy.value || switching.value || readingPage.value || materialBusy.value) return;
  const index = record.value.messages.findIndex((item) => item.id === messageId);
  if (index < 0) return;
  if (index < record.value.messages.length - 1 && !window.confirm("重新生成此条回复将移除其后的对话内容，是否继续？")) return;
  const target = record.value.messages[index];
  const precedingUser = record.value.messages[index - 1]?.role === "user" ? record.value.messages[index - 1] : undefined;
  const isInitialTurn = index <= 1;
  record.value.messages = record.value.messages.slice(0, index);
  busy.value = true; error.value = ""; stopping.value = false; streamStatusText.value = "";
  activeMessageId = ""; pendingStreamText = "";
  window.clearTimeout(streamFlushTimer); streamFlushTimer = 0;
  const token = ++sendToken;
  try {
    await refreshSettings();
    if (token !== sendToken || disposed) return;
    if (contextImage.value) {
      if (!imageConfirmed.value) throw new Error("请先确认图片接收服务，或移除图片。");
      const reason = imageServiceError(settings.value, desktopPaired.value);
      if (reason) throw new Error(reason);
      validateImageRequest(settings.value, contextImage.value);
    }
    if (settings.value.serviceMode !== "dsh") delete record.value.dshSessionId;
    const requestRecord = isInitialTurn ? { ...record.value, messages: [] } : record.value;
    activeMaterialLimit.value = sidePanelMaterialLimit(requestRecord);
    const defaultActionLabel = `${actions.find((item) => item.id === target.action)?.label ?? ""}所选材料`;
    const promptQuestion = isInitialTurn && precedingUser?.content === defaultActionLabel ? "" : (precedingUser?.content ?? "");
    const effectiveMaterial = material.value || (isInitialTurn ? target.sourceText : "");
    const effectiveFiles = allContextFiles.value.length ? allContextFiles.value : (target.sourceFiles ?? []);
    const request = sidePanelRequest(requestRecord, promptQuestion, effectiveMaterial, target.action, effectiveFiles, settings.value.serviceMode === "dsh");
    request.image = contextImage.value;
    request.demoMode = settings.value.demoMode;
    request.promptContext = { title: sourceTitle.value, source: sourceUrl.value || (effectiveMaterial ? "手动添加材料" : "直接提问") };
    const now = Date.now();
    activeMessageId = crypto.randomUUID();
    record.value.messages.push({ id: activeMessageId, createdAt: now, role: "assistant", content: "", action: request.action, triggerSource: "toolbar", status: "streaming", sourceText: request.selectedText, sourceFiles: target.sourceFiles, imageName: target.imageName });
    startedAt = now; followBottom.value = true;
    void persist(); scrollToBottom();
    openStreamPort(request);
  } catch (cause) {
    const message = record.value.messages.find((item) => item.id === activeMessageId);
    if (message?.status === "streaming") finish("error", errorText(cause));
    else { busy.value = false; error.value = errorText(cause); }
  }
}

function flushStreamText(force = false): void {
  if (streamFlushTimer) {
    window.clearTimeout(streamFlushTimer);
    streamFlushTimer = 0;
  }
  if (!pendingStreamText) return;
  const message = record.value.messages.find((item) => item.id === activeMessageId);
  if (!message) { pendingStreamText = ""; return; }
  const chunk = !force && settings.value.serviceMode === "internal"
    ? takeUnicodePrefix(pendingStreamText, message.content.length > 4000 ? 384 : 96)
    : pendingStreamText;
  pendingStreamText = pendingStreamText.slice(chunk.length);
  message.content += chunk;
  scheduleSave(); scrollToBottom();
  if (pendingStreamText) scheduleStreamFlush(message.content.length);
}

function scheduleStreamFlush(currentLength: number): void {
  if (streamFlushTimer) return;
  const delay = currentLength > 4000 ? 100 : 32;
  streamFlushTimer = window.setTimeout(() => {
    streamFlushTimer = 0;
    flushStreamText();
  }, delay);
}

function receive(event: AIStreamPortMessage): void {
  if (event.type === "heartbeat") return;
  const message = record.value.messages.find((item) => item.id === activeMessageId);
  if (!message || !busy.value) return;
  if (event.type === "chunk") {
    streamStatusText.value = "";
    const firstChunk = !message.content && !pendingStreamText;
    pendingStreamText += event.content;
    if (firstChunk) flushStreamText(true);
    else scheduleStreamFlush(message.content.length);
    return;
  }
  if (event.type === "replace") {
    if (streamFlushTimer) {
      window.clearTimeout(streamFlushTimer);
      streamFlushTimer = 0;
    }
    pendingStreamText = "";
    message.content = event.content;
    scheduleSave(); scrollToBottom();
    return;
  }
  if (event.type === "status") { streamStatusText.value = event.status; return; }
  if (event.type === "session") record.value.dshSessionId = event.sessionId;
  else if (event.type === "start" && event.executionLabel) serviceLabel.value = event.executionLabel;
  else if (event.type === "thinkingDone") { flushStreamText(true); message.thinkingDurationMs = Date.now() - startedAt; }
  else if (event.type === "tool") {
    flushStreamText(true);
    message.toolEvents = mergeToolEvent(message.toolEvents ?? [], event.tool);
  } else if (event.type === "question" || event.type === "interaction" || event.type === "approval") {
    flushStreamText(true);
    message.dshQuestions = mergeDshInteractionBatch(message.dshQuestions ?? [], event.batch);
  } else if (event.type === "questionDone") answered(message.id, event.callId, {});
  else if (event.type === "done") { finish("done"); return; }
  else if (event.type === "stopped") { finish("stopped", event.reason || "已中断回复接收"); return; }
  else if (event.type === "error") { finish("error", event.error); return; }
  scheduleSave(); scrollToBottom();
}
function finish(status: "done" | "stopped" | "error", reason = ""): void {
  flushStreamText(true);
  const message = record.value.messages.find((item) => item.id === activeMessageId);
  if (message) {
    message.status = status; message.completedAt = Date.now(); message.processDurationMs = message.completedAt - startedAt;
    if (status === "error") message.content = appendStreamFailure(message.content, reason);
    else if (reason) message.stopReason = reason;
  }
  const previous = port; port = null; previous?.disconnect();
  busy.value = false; stopping.value = false; streamStatusText.value = "";
  void persist(); scrollToBottom();
}
function stop(): void {
  if (!port) { sendToken += 1; finish("stopped"); notice.value = "请求已取消，尚未发送。"; return; }
  stopping.value = true;
  try { port?.postMessage({ type: "stop" }); }
  catch { finish("stopped", "已停止接收回复。"); }
}
function answered(messageId: string, callId: string, patch: { answers?: DshAnswer[]; decision?: "allowed-once" | "rejected" }): void {
  const message = record.value.messages.find((item) => item.id === messageId);
  if (message) message.dshQuestions = message.dshQuestions?.map((batch) => batch.callId === callId ? { ...batch, ...patch, submitted: true } : batch);
  void persist();
}

async function loadHistory(more = false): Promise<void> {
  const requestId = ++historyRequestId; historyOpen.value = true; historyLoading.value = true; error.value = "";
  try {
    const response = await chrome.runtime.sendMessage({
      type: "yunai:searchConversations",
      payload: {
        keyword: historyKeyword.value,
        favoriteOnly: historyFavoriteOnly.value,
        archivedOnly: historyArchivedOnly.value,
        offset: more ? historyItems.value.length : 0,
        limit: 20
      }
    } satisfies RuntimeMessage) as { ok?: boolean; page?: ConversationSearchPage; error?: string };
    if (requestId !== historyRequestId) return;
    if (!response?.ok || !response.page) throw new Error(response?.error || "读取历史失败");
    historyItems.value = more ? [...historyItems.value, ...response.page.items] : response.page.items;
    historyMore.value = response.page.hasMore;
  } catch (cause) { if (requestId === historyRequestId) error.value = errorText(cause); }
  finally { if (requestId === historyRequestId) historyLoading.value = false; }
}

async function deleteOrRestoreHistoryItem(item: ConversationSearchItem, actionType: "delete" | "restore"): Promise<void> {
  if (actionType === "delete" && !window.confirm(`确认永久删除对话「${item.title}」？`)) return;
  try {
    const response = await chrome.runtime.sendMessage({
      type: "yunai:updateConversationMeta",
      payload: { id: item.id, change: { type: actionType } }
    } satisfies RuntimeMessage) as { ok?: boolean; error?: string };
    if (!response?.ok) throw new Error(response?.error || "操作历史失败");
    if (actionType === "delete" && record.value.id === item.id) {
      record.value = emptyConversation();
    }
    await loadHistory(false);
  } catch (cause) { error.value = errorText(cause); }
}

async function enableDemoModeInSidePanel(): Promise<void> {
  const latest = await getSettings();
  await saveSettings({ ...latest, demoMode: true });
  await refreshSettings();
}
async function openConversation(id: string): Promise<boolean> {
  if (busy.value || switching.value || readingPage.value || materialBusy.value) return false;
  switching.value = true; error.value = "";
  try {
    if (!await persist()) return false;
    await refreshSettings();
    const response = await chrome.runtime.sendMessage({ type: "yunai:getConversation", payload: { id } } satisfies RuntimeMessage) as { ok?: boolean; record?: ConversationRecord; error?: string };
    if (!response?.ok || !response.record) throw new Error(response?.error || "这段对话已不存在。");
    if (record.value.id !== id) await archiveCurrent();
    if (response.record.dshSessionId && settings.value.serviceMode === "dsh") {
      const restored = await chrome.runtime.sendMessage({ type: "yunai:dshArchive", payload: { sessionId: response.record.dshSessionId, archived: false } } satisfies RuntimeMessage) as { ok?: boolean; error?: string };
      if (!restored?.ok) throw new Error(restored?.error || "DSH 会话恢复失败");
    }
    if (settings.value.serviceMode !== "dsh") delete response.record.dshSessionId;
    record.value = { ...response.record, extensionOnly: true };
    contextFiles.value = [...([...record.value.messages].reverse().find((message) => message.sourceFiles?.length)?.sourceFiles ?? [])];
    contextImage.value = undefined; imageConfirmed.value = false; materialsExpanded.value = false;
    for (const message of record.value.messages) if (message.status === "streaming") { message.status = "stopped"; message.stopReason = "此记录尚未确认完成。"; }
    material.value = contextFiles.value.length ? "" : record.value.baseConversationText; sourceTitle.value = record.value.contextLabel; sourceUrl.value = record.value.contextPrivacy;
    question.value = ""; action.value = "custom"; historyOpen.value = false; followBottom.value = true;
    scrollToBottom(); questionInput.value?.focus();
    return true;
  } catch (cause) { error.value = errorText(cause); return false; }
  finally { switching.value = false; }
}
async function exportConversation(): Promise<void> {
  const blob = new Blob([formatConversationTranscript(record.value)], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob); const link = document.createElement("a");
  link.href = url; link.download = `${record.value.title.replace(/[\\/:*?"<>|]/gu, "_")}.md`; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function scrollToBottom(): void { void nextTick(() => { if (followBottom.value && transcript.value) transcript.value.scrollTop = transcript.value.scrollHeight; }); }
function jumpToBottom(): void {
  followBottom.value = true;
  if (transcript.value) transcript.value.scrollTop = transcript.value.scrollHeight;
}
function trackScroll(): void { const element = transcript.value; if (element) followBottom.value = element.scrollHeight - element.scrollTop - element.clientHeight < 80; }
function openOptions(): void { void chrome.runtime.openOptionsPage(); }
function dispose(): void {
  if (disposed) return; disposed = true;
  sendToken += 1;
  pendingSkillConfirm.value?.resolve(false);
  pendingSkillConfirm.value = null;
  contextImage.value = undefined;
  chrome.storage.onChanged.removeListener(onStorageChanged);
  window.removeEventListener("keydown", onGlobalKeydown);
  window.removeEventListener("pagehide", dispose); window.clearTimeout(saveTimer); window.clearTimeout(streamFlushTimer);
  if (busy.value) { try { port?.postMessage({ type: "stop" }); } catch { /* 关闭后由断连处理后台取消。 */ } finish("stopped", "侧栏已关闭，已停止接收回复。"); }
}
onBeforeUnmount(dispose);
</script>

<template>
  <main class="sidepanel-shell">
    <header class="panel-header">
      <span class="sidepanel-brand-emblem yunai-brand-emblem" aria-hidden="true">
        <svg width="19" height="19" viewBox="0 0 128 128" fill="none">
          <path d="M59 34L66.5 56.5L89 64L66.5 71.5L59 94L51.5 71.5L29 64L51.5 56.5L59 34Z" stroke="currentColor" stroke-width="8" stroke-linejoin="round"/>
          <path d="M84 30V46M76 38H92" stroke="currentColor" stroke-width="8" stroke-linecap="round"/>
        </svg>
      </span>
      <div class="brand-copy"><p>企业网页工作助手</p><h1>芋艿</h1></div>
      <nav aria-label="对话操作">
        <button type="button" :disabled="busy || switching || readingPage || materialBusy" aria-label="新对话" title="新对话" @click="newConversation"><Plus :size="18" /></button>
        <button data-history-trigger type="button" :disabled="busy || switching || readingPage || materialBusy" aria-label="历史对话" title="历史对话" @click="loadHistory()"><History :size="18" /></button>
        <button type="button" aria-label="设置" title="设置" @click="openOptions"><Settings :size="18" /></button>
      </nav>
    </header>
    <div class="service-summary-row">
      <p class="service-summary">本次服务：{{ serviceLabel || '正在读取服务配置…' }}</p>
      <button type="button" class="sidepanel-theme-trigger" :aria-expanded="themeOpen" aria-label="切换主题模板" @click="themeOpen = !themeOpen">
        <Palette :size="12" />{{ currentStyleLabel }}
      </button>
    </div>
    <section v-if="themeOpen" class="sidepanel-theme-panel" aria-label="外观与主题">
      <div class="sidepanel-theme-row">
        <span>主题</span>
        <div class="yunai-seg" role="group" aria-label="选择主题模板">
          <button v-for="item in THEME_STYLE_OPTIONS" :key="item.id" type="button" :class="{ 'is-active': settings.appearance.style === item.id }" :aria-pressed="settings.appearance.style === item.id" @click="changeSidePanelTheme({ style: item.id })">{{ item.label }}</button>
        </div>
      </div>
      <div class="sidepanel-theme-row">
        <span>深色模式</span>
        <div class="yunai-mode-switch" role="radiogroup" aria-label="深色模式">
          <button v-for="mode in THEME_MODE_OPTIONS" :key="mode.id" type="button" role="radio" :class="{ 'is-active': settings.appearance.mode === mode.id }" :aria-checked="settings.appearance.mode === mode.id" @click="changeSidePanelTheme({ mode: mode.id })"><span class="yunai-mode-dot" aria-hidden="true"></span>{{ mode.label }}</button>
        </div>
      </div>
    </section>
    <div v-if="serviceWarning && !record.messages.length" class="service-setup-banner" role="status">
      <span>{{ serviceWarning }}</span>
      <div>
        <button type="button" @click="openOptions">前往设置</button>
        <button type="button" @click="enableDemoModeInSidePanel">离线示例</button>
      </div>
    </div>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div v-if="saveError" class="error" role="alert">{{ saveError }} <button type="button" @click="persist">重试保存</button></div>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <section v-if="pendingSkillConfirm" ref="skillConfirmBox" class="incoming-draft" role="dialog" aria-modal="false" aria-label="确认执行技能" @keydown.escape.prevent="resolveSkillConfirm(false)">
      <strong>确认在当前页面执行「{{ pendingSkillConfirm.command.skill.name }}」？</strong>
      <p>目标页面：{{ pendingSkillConfirm.targetTitle }}（{{ pendingSkillConfirm.targetOrigin }}）<br />执行方式：{{ pendingSkillConfirm.command.operation === 'start' ? `每 ${pendingSkillConfirm.command.intervalMinutes || pendingSkillConfirm.command.skill.schedule?.defaultIntervalMinutes || 10} 分钟` : '单次执行' }}</p>
      <div><button type="button" class="primary" @click="resolveSkillConfirm(true)">确认执行</button><button type="button" @click="resolveSkillConfirm(false)">取消</button></div>
    </section>
    <section v-if="pendingDraft" class="incoming-draft" aria-label="待处理选区">
      <strong>{{ pendingDraft.conversationId ? '待打开的历史对话' : `右键选区 · ${pendingDraft.title}` }}</strong>
      <p>{{ pendingDraft.text.slice(0, 160) }}{{ pendingDraft.text.length > 160 ? '…' : '' }}</p>
      <small v-if="!pendingDraft.conversationId">{{ pendingDraft.text.length }} 字，尚未发送</small>
      <div>
        <button v-if="!pendingDraft.conversationId" type="button" class="primary" :disabled="busy || switching || readingPage || materialBusy" @click="useDraft(true)">立即处理</button>
        <button type="button" :class="{ primary: Boolean(pendingDraft.conversationId) }" :disabled="busy || switching || readingPage || materialBusy" @click="useDraft(false)">{{ pendingDraft.conversationId ? '打开历史对话' : '用于新对话' }}</button>
        <button type="button" @click="dismissDraft()">忽略</button>
      </div>
    </section>
    <section v-if="historyOpen" class="history-view" aria-label="历史对话列表">
      <div class="history-toolbar"><button type="button" @click="historyOpen = false">返回对话</button><h2>历史对话</h2></div>
      <form class="history-search" @submit.prevent="loadHistory()"><input v-model="historyKeyword" aria-label="搜索历史对话" placeholder="搜索标题或内容" /><button :disabled="historyLoading">搜索</button></form>
      <div class="history-toggles">
        <label><input v-model="historyFavoriteOnly" type="checkbox" />只看收藏</label>
        <label><input v-model="historyArchivedOnly" type="checkbox" />已归档</label>
      </div>
      <p v-if="!historyLoading && !historyItems.length" class="notice">暂无匹配的对话。</p>
      <div v-for="item in historyItems" :key="item.id" class="history-row">
        <button class="history-item" :disabled="switching" @click="openConversation(item.id)"><strong>{{ item.title }}</strong><small>{{ item.snippet }}</small></button>
        <button v-if="historyArchivedOnly" type="button" class="history-row-action" title="恢复" aria-label="恢复对话" @click="deleteOrRestoreHistoryItem(item, 'restore')"><RotateCcw :size="14" /></button>
        <button type="button" class="history-row-action danger-action" title="删除" aria-label="删除对话" @click="deleteOrRestoreHistoryItem(item, 'delete')"><Trash2 :size="14" /></button>
      </div>
      <button v-if="historyMore" :disabled="historyLoading" @click="loadHistory(true)">加载更多</button>
      <p v-if="historyLoading" role="status">正在读取历史…</p>
    </section>
    <template v-else>
      <section v-if="!record.messages.length" class="material-section" aria-label="本次材料">
        <div class="material-heading"><label for="material">本次材料</label><button type="button" :disabled="!ready || busy || readingPage || materialBusy" @click="readPage">{{ readingPage ? '正在读取…' : '读取当前页' }}</button></div>
        <p class="notice">粘贴文字，或读取当前页正文。</p>
        <details :open="Boolean(material)">
          <summary>{{ material ? `${sourceTitle || '手动材料'} · ${material.length} 字` : '粘贴材料' }}</summary>
          <p v-if="sourceUrl" class="source-url">{{ sourceUrl }}</p>
          <textarea id="material" v-model="material" maxlength="64000" rows="4" aria-label="材料预览" placeholder="粘贴需要处理的文字" :disabled="busy"></textarea>
          <p v-if="materialNotice" class="notice">{{ materialNotice }}</p>
          <button v-if="material" type="button" @click="material = ''; sourceTitle = ''; sourceUrl = ''; materialNotice = ''">移除材料</button>
        </details>
      </section>
      <details v-if="!dshConversation" class="material-section material-attachments" aria-label="网页与图片材料" :open="materialsExpanded" @toggle="materialsExpanded = ($event.target as HTMLDetailsElement).open">
        <summary>{{ materialSummary }}</summary>
        <div class="material-attachments-body">
        <MaterialPicker v-model:files="contextFiles" v-model:image="contextImage" v-model:confirmed="imageConfirmed" v-model:busy="materialBusy"
          :recipient="imageRecipient(settings)" :service-label="serviceLabel" :service-endpoint="getSelectedServiceDisplayEndpoint(settings)"
          :image-error="imageError" :disabled="busy || switching || readingPage" :pages-disabled="Boolean(record.messages.length)" />
        <article v-for="file in contextFiles" :key="file.id" class="context-file-card">
          <div class="context-file-head">
            <strong :title="file.name">{{ file.name }}</strong>
            <button v-if="!record.messages.length" type="button" class="context-file-remove" :aria-label="`移除 ${file.name}`" :disabled="busy || materialBusy" @click="contextFiles = contextFiles.filter(item => item.id !== file.id)">移除</button>
          </div>
          <p class="source-url">{{ file.sourceUrl || file.extension }}</p>
          <small>读取 {{ file.content.length }} 字，本次发送 {{ includedContextCharacters(allContextFiles, file.id, materialLimit) }} 字{{ file.captureLimited ? '；采集已达上限' : '' }}</small>
          <details class="context-file-details"><summary>查看发送正文</summary><pre class="context-material-preview">{{ file.content.trim().slice(0, includedContextCharacters(allContextFiles, file.id, materialLimit)) || '本项超出材料总上限，未发送；请移除前面的材料后重试。' }}</pre></details>
        </article>
        <p v-if="contextFiles.length" class="notice">{{ describeAssistantContext('', allContextFiles, materialLimit) }}</p>
        </div>
      </details>
      <div v-else-if="contextImage" class="dsh-image-warning" role="status">
        <span>当前 DSH 会话不支持附带图片（{{ contextImage.name }}）</span>
        <button type="button" @click="contextImage = undefined; imageConfirmed = false">移除图片</button>
      </div>
      <div v-if="record.messages.length" class="conversation-heading"><h2>{{ record.title }}</h2><button type="button" @click="exportConversation">导出</button></div>
      <p v-if="busy && streamStatusText" class="stream-status-pill" role="status">{{ streamStatusText }}</p>
      <div class="transcript-wrap">
        <section ref="transcript" class="transcript" aria-label="对话内容" @scroll="trackScroll">
          <p v-if="!record.messages.length" class="empty-state">添加资料，或直接提问；输入 @ 可调用技能。</p>
          <Message v-for="message in record.messages" :key="message.id" :message="message" :session-id="record.dshSessionId || ''" :active="busy && message.id === activeMessageId" :busy="busy" @answered="(callId, patch) => answered(message.id, callId, patch)" @regenerate="regenerate" />
        </section>
        <button v-if="!followBottom && record.messages.length" type="button" class="scroll-latest" @click="jumpToBottom">回到最新 ↓</button>
      </div>
      <form class="composer" @submit.prevent="send">
        <div class="composer-head">
          <label v-if="!record.messages.length" class="action-picker">处理方式 <select v-model="action" :disabled="busy" aria-label="处理方式"><option v-for="item in actions" :key="item.id" :value="item.id">{{ item.label }}</option></select></label>
          <label v-else for="question">{{ dshConversation ? '继续对话' : '继续提问' }}</label>
        </div>
        <div class="skill-input-wrap">
          <div v-if="skillMenuVisible" class="skill-menu" role="listbox" aria-label="可用技能">
            <div v-if="!skillCandidates.length" class="skill-option-description" style="padding: 8px">未找到匹配的 Skill</div>
            <button v-for="(skill, index) in skillCandidates" :key="skill.id" type="button" class="skill-option" :class="{ 'is-active': index === skillActiveIndex }" role="option" :aria-selected="index === skillActiveIndex" @pointerdown.prevent="selectSkillCandidate(index)">
              <span class="skill-option-copy">
                <span class="skill-option-name">@{{ skill.name }}</span>
                <span class="skill-option-description">{{ skill.description }}</span>
              </span>
              <span class="skill-option-source">{{ "source" in skill && skill.source === "user" ? "自定义" : "内置" }}</span>
            </button>
          </div>
          <textarea id="question" ref="questionInput" v-model="question" rows="3" maxlength="12000" aria-label="提问内容" aria-autocomplete="list" :aria-expanded="skillMenuVisible" :disabled="busy || switching || readingPage || materialBusy" placeholder="输入问题或 @技能，Enter 发送 · Shift+Enter 换行" @input="refreshSkillMenu" @click="refreshSkillMenu" @focus="refreshSkillMenu" @blur="onQuestionBlur" @keydown="onQuestionKeydown"></textarea>
        </div>
        <small>{{ dshConversation ? '发送到当前 DSH 会话。' : record.messages.length ? '继续基于当前材料与对话追问（上下文上限 12,000 字）。' : inputSummary }}{{ contextImage ? ' 本轮附带原图。' : '' }}</small>
        <button v-if="busy" class="primary" type="button" :disabled="stopping" @click="stop"><Square :size="16" />{{ stopping ? '正在停止…' : '停止' }}</button>
        <button v-else class="primary" type="submit" :disabled="!ready || switching || readingPage || materialBusy || (!question.trim() && (!hasMaterial || record.messages.length > 0))"><Send :size="16" />发送</button>
      </form>
    </template>
  </main>
</template>
