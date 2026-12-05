<script setup lang="ts">
import { nextTick, computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import {
  AlertTriangle, ArrowLeftRight, BellRing, BookOpen, ChevronDown, ChevronRight, Eye, FileCode2, FileJson,
  GitBranch, HelpCircle, Pencil, PencilLine, Plus, RotateCcw, Search, Sparkles, Trash2, Wrench
} from "lucide-vue-next";
import { extractDocumentText } from "./documentText";
import { dshHealthUrl } from "../shared/dshService";
import {
  LOCAL_FILE_EXTENSIONS,
  YUNAI_LOCAL_FOLDER_META_KEY,
  isOpenableUrl
} from "../shared/navigationSearch";
import { DEFAULT_PROMPTS, DEFAULT_SETTINGS, YUNAI_SETTINGS_KEY, getSettings, mergeDesktopSettings, mergeSettings, saveSettings } from "../shared/settings";
import { applyThemeToElement, THEME_MODE_OPTIONS, THEME_STYLE_OPTIONS } from "../shared/theme";
import type { ThemeMode, ThemeStyle } from "../shared/types";
import { DESKTOP_PAIR_KEY, desktopRequest, isDesktopPaired } from "../shared/desktopBridge";
import { checkDesktopConnection, validateDesktopSkills } from "../shared/desktopCooperation";
import { DEFAULT_ONBOARDING_STEPS, completeStep, onboardingProgress, shouldShowOnboarding } from "../shared/intranet/onboarding";
import { upsertSitePreference } from "../shared/intranet/siteActionPrefs";
import { filterSkillMentions } from "../shared/skillMention";
import { listBuiltInSkills } from "../shared/skills";
import {
  buildUserSkillSource,
  loadStoredUserSkills,
  parseUserSkillSource,
  saveStoredUserSkills,
  YUNAI_USER_SKILLS_KEY,
  stripUserSkillHeader
} from "../shared/userSkills";
import type { StoredUserSkill, UserSkillFormValue } from "../shared/userSkills";
import type {
  DebugLogEntry,
  DiagnosticReport,
  ExternalApiFormat,
  NavigationSearchResult,
  RuntimeMessage,
  SelectionAction,
  YunaiSettings
} from "../shared/types";
import type { LocalFolderMeta } from "../shared/navigationSearch";
import { PAGE_TOOL_ENTRIES, pageToolUrl } from "../shared/pageToolNavigation";
import {
  validateConfigSnapshot,
  summarizeConfigSnapshot,
  type ConfigSnapshot,
  type ConfigSnapshotSummary
} from "../shared/configBackup";
import { countIntranetFeatures } from "../shared/intranet/featureCatalog";
import { buildBuiltInSkillCopyDraft, builtInSkillDisplayName } from "../shared/builtinSkillCopy";

type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: () => Promise<FileSystemDirectoryHandle>;
};
type DirectoryEntryHandle = FileSystemDirectoryHandle | FileSystemFileHandle;
type IterableDirectoryHandle = FileSystemDirectoryHandle & {
  entries: () => AsyncIterableIterator<[string, DirectoryEntryHandle]>;
};
const SETTINGS_SECTION_IDS = ["general", "ai-service", "conversation", "prompt-actions", "local-data", "page-tools", "user-skills", "config-backup", "developer", "privacy"] as const;
type SettingsSectionId = typeof SETTINGS_SECTION_IDS[number];

const BUILTIN_SKILL_ORDER = [
  // 原 10 个内网通用页面 Skill
  "export-page-markdown",
  "page-outline",
  "same-origin-links",
  "highlight-keyword",
  "export-table-csv",
  "table-statistics",
  "table-filter",
  "form-field-inventory",
  "save-form-draft",
  "restore-form-draft",
  // 1.1.0 新增 20 个页面 Skill
  "slugify-export-title",
  "copy-selection-markdown",
  "image-alt-audit",
  "link-health-probe",
  "page-reading-progress",
  "heading-anchor-map",
  "page-change-watch",
  "date-normalize",
  "expand-all-collapsed",
  "page-word-counter",
  "qr-decode-selection",
  "ocr-image-alt",
  "export-annotated-html",
  "password-strength-guide",
  "css-class-inventory",
  "inline-style-audit",
  "json-format-highlight",
  "lazy-load-images",
  "copy-visible-text",
  "print-friendly-view",
  "keep-login-alive",
  "pomodoro-reminder",
  "batch-create-branches"
] as const;

const skillKeyword = ref("");
const desktopPaired = ref(false);
const allBuiltInSkills = computed(() => {
  const skills = listBuiltInSkills();
  return [...skills].sort(
    (a, b) => (BUILTIN_SKILL_ORDER as readonly string[]).indexOf(a.id) - (BUILTIN_SKILL_ORDER as readonly string[]).indexOf(b.id)
  );
});

const visibleBuiltInSkills = computed(() => filterSkillMentions(allBuiltInSkills.value, skillKeyword.value, Infinity));
const visibleUserSkills = computed(() => filterSkillMentions(userSkills.value, skillKeyword.value, Infinity));

const TEMPLATE_SKILL_ICONS: Record<string, typeof BookOpen> = {
  "keep-login-alive": BookOpen,
  "pomodoro-reminder": BellRing,
  "batch-create-branches": GitBranch
};

function builtInSkillIcon(id: string) {
  return TEMPLATE_SKILL_ICONS[id] ?? Sparkles;
}

const PAGE_TOOL_ICONS: Record<string, typeof Eye> = {
  monitor: Eye,
  help: HelpCircle,
  incident: AlertTriangle,
  inline: PencilLine,
  transfer: ArrowLeftRight,
  intranet: Wrench
};


function pageToolIcon(id: string) {
  return PAGE_TOOL_ICONS[id] ?? Wrench;
}
type SkillEditorFile = "SKILL.md" | "skill.json" | "browser.js";

const MAX_INDEX_TEXT_CHARS = 5000;
const MAX_INDEX_FILES = 5000;
const LOCAL_FILE_EXTENSION_SET = new Set<string>(LOCAL_FILE_EXTENSIONS);

const settings = reactive<YunaiSettings>({ ...DEFAULT_SETTINGS });

const siteHostname = ref("");
const siteDefaultAction = ref<SelectionAction>("explain");
const sitePreferenceMessage = ref("");
const setupProgress = computed(() => onboardingProgress(settings.onboarding));
const showSetup = computed(() => shouldShowOnboarding(settings.onboarding));
function toggleSetupStep(id: string) {
  settings.onboarding = settings.onboarding.completed.includes(id)
    ? { ...settings.onboarding, completed: settings.onboarding.completed.filter(value => value !== id) }
    : completeStep(settings.onboarding, id);
  void persist();
}
async function saveSitePreference() {
  try {
    settings.siteActionPreferences = upsertSitePreference(settings.siteActionPreferences, { hostname: siteHostname.value, defaultAction: siteDefaultAction.value });
    await persist();
    if (saveError.value) { sitePreferenceMessage.value = saveError.value; return; }
    sitePreferenceMessage.value = "已保存；打开该站点的选区面板时突出默认动作，不自动发送。";
  } catch (error) { sitePreferenceMessage.value = error instanceof Error ? error.message : "保存失败"; }
}

// 配置备份状态
const backupStatus = ref<{ exists: boolean; createdAt?: number; bytes?: number; sections: number; autoBackup: boolean; updatedAt: number }>({
  exists: false,
  sections: 0,
  autoBackup: true,
  updatedAt: 0
});
const backupBusy = ref(false);
const backupMessage = ref("");
const backupError = ref("");
const backupIncludeSecrets = ref(false);
const backupIncludeConversations = ref(false);
const backupImport = ref<{ snapshot: ConfigSnapshot; summary: ConfigSnapshotSummary; fileName: string } | null>(null);
const backupImportMode = ref<"merge" | "replace">("merge");
const saved = ref(false);
const saving = ref(false);
const saveError = ref("");
const desktopStatus = ref("未检查桌面连接");
const desktopConnecting = ref(false);
const desktopConnectionChecked = ref(false);
const extensionId = typeof chrome !== "undefined" ? chrome.runtime?.id ?? "" : "";
let saveQueue = Promise.resolve();
let saveRevision = 0;
let excludedDomainsSaveTimer = 0;
const indexingFolder = ref(false);
const indexProgress = ref(0);
let indexingCancelled = false;
const localFolderMeta = ref<LocalFolderMeta | null>(null);
const localFolderError = ref("");
const userSkills = ref<StoredUserSkill[]>([]);
const userSkillError = ref("");
const userSkillNotice = ref("");
const skillEditorOpen = ref(false);
const skillTreeExpanded = ref(true);
const activeSkillFile = ref<SkillEditorFile>("skill.json");
const editingSkillId = ref<string | null>(null);
const skillDraft = reactive({
  id: "",
  name: "",
  description: "",
  aliasesText: "",
  triggersText: "",
  allowedMatchesText: "https://*.example.com/*",
  world: "ISOLATED" as "ISOLATED" | "MAIN",
  scheduleEnabled: false,
  defaultIntervalMinutes: 10,
  minIntervalMinutes: 1,
  maxIntervalMinutes: 720,
  instructions: "# 我的 Skill\n\n说明这个 Skill 的用途、使用方式和注意事项。",
  browserCode: "(async () => {\n  return { ok: true, message: \"执行成功。\" };\n})();"
});
const skillDraftSnapshot = ref("");
const skillDraftDirty = computed(() => skillEditorOpen.value && JSON.stringify(skillDraft) !== skillDraftSnapshot.value);
function captureSkillDraftSnapshot(): void {
  skillDraftSnapshot.value = JSON.stringify(skillDraft);
}
function confirmDiscardSkillDraft(): boolean {
  return !skillDraftDirty.value || window.confirm("当前技能编辑器有未保存的修改，确定放弃并继续？");
}
function closeSkillEditor(): void {
  if (!confirmDiscardSkillDraft()) return;
  skillEditorOpen.value = false;
  editingSkillId.value = null;
  userSkillError.value = "";
  userSkillNotice.value = "";
}
function onBeforeUnload(event: BeforeUnloadEvent): void {
  if (!skillDraftDirty.value) return;
  event.preventDefault();
  event.returnValue = "";
}
const debugLogs = ref<DebugLogEntry[]>([]);
const loadingDebugLogs = ref(false);
const debugLogPage = ref(1);
const debugLogPageSize = 10;
const debugLogTotal = ref(0);
const debugLogTotalPages = ref(1);
const diagnosticReport = ref<DiagnosticReport | null>(null);
const runningDiagnostics = ref(false);
const activeNavSection = ref<SettingsSectionId>("general");
let navScrollFrame = 0;
let navSettlingTimer = 0;
let programmaticNavInProgress = false;
const promptActions: Array<{ id: SelectionAction; label: string; hint: string }> = [
  { id: "explain", label: "解释", hint: "用于说明含义、背景、概念和注意事项" },
  { id: "summarize", label: "总结", hint: "用于提炼结论、要点和后续追问方向" },
  { id: "translate", label: "翻译", hint: "用于中英互译及术语保留" },
  { id: "expand", label: "扩写", hint: "用于增强表达、补充背景和完善文案" },
  { id: "condense", label: "缩写", hint: "用于压缩冗余、保留关键信息" },
  { id: "custom", label: "自定义", hint: "默认为空，可填写需要模型遵循的自定义提示词" }
];
const otherPromptActions = promptActions.filter(action => action.id !== "custom");
const externalFormats: Array<{ id: ExternalApiFormat; label: string; hint: string }> = [
  { id: "openai", label: "OpenAI 兼容", hint: "适用于 OpenAI、DeepSeek、通义千问等 Chat Completions 接口" },
  { id: "anthropic", label: "Anthropic Messages", hint: "适用于 Claude Messages 流式接口" },
  { id: "gemini", label: "Google Gemini", hint: "适用于 Gemini streamGenerateContent 流式接口" }
];
const externalModelOptions: Record<ExternalApiFormat, string[]> = {
  openai: ["gpt-4o-mini", "gpt-4o", "deepseek-chat", "qwen-plus"],
  anthropic: ["claude-3-5-haiku-latest", "claude-3-7-sonnet-latest", "claude-sonnet-4-20250514"],
  gemini: ["gemini-2.0-flash", "gemini-2.5-flash", "gemini-2.5-pro"]
};
const activePrompts = computed(() =>
  settings.serviceMode === "internal" ? settings.internalService.prompts : settings.externalService.prompts
);
const serviceModeLabel = computed(() =>
  settings.serviceMode === "internal" ? "企业服务" : settings.serviceMode === "dsh" ? "DSH Agent" : "模型 API"
);
const serviceModeHint = computed(() =>
  settings.serviceMode === "internal"
    ? "使用已配置的企业流式接口"
    : settings.serviceMode === "dsh"
      ? "通过 DSH 网关调用 Agent；网络与工具权限由 DSH 部署决定"
      : "使用已配置的模型接口，可部署在内网或外网"
);
const dshTesting = ref(false);
const dshTestStatus = ref("");
const activeExternalProfile = computed(() => settings.externalService.profiles[settings.externalService.format]);
const activeExternalModelOptions = computed(() => externalModelOptions[settings.externalService.format]);

const skillTabIndex = ref(0);
function navigateSkillCards(event: KeyboardEvent): void {
  if (!["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
  const buttons = [...(event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>("button")];
  const current = buttons.indexOf(event.target as HTMLButtonElement);
  if (current < 0) return;
  event.preventDefault();
  const delta = ["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 1;
  skillTabIndex.value = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1 : (current + delta + buttons.length) % buttons.length;
  buttons[skillTabIndex.value].focus();
}
const isMacPlatform = typeof navigator !== "undefined" && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent);
const shortcutLabels = reactive({
  "yunai-explore": isMacPlatform ? "⌘J" : "Ctrl+J",
  "yunai-chat": isMacPlatform ? "⌘K" : "Ctrl+K",
  "yunai-analyze": isMacPlatform ? "⌘L" : "Ctrl+L"
});
const settingsReady = ref(false);
const initError = ref("");
onMounted(async () => {
  try {
    Object.assign(settings, await getSettings());
    if (typeof chrome !== "undefined" && chrome.commands?.getAll) {
      const commands = await chrome.commands.getAll().catch(() => []);
      for (const cmd of commands) {
        if (cmd.name && cmd.shortcut && cmd.name in shortcutLabels) {
          shortcutLabels[cmd.name as keyof typeof shortcutLabels] = cmd.shortcut;
        }
      }
    }
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      const stored = await chrome.storage.local.get(YUNAI_LOCAL_FOLDER_META_KEY);
      localFolderMeta.value = (stored[YUNAI_LOCAL_FOLDER_META_KEY] as LocalFolderMeta | undefined) ?? null;
    }
    userSkills.value = await loadStoredUserSkills().catch(() => []);
    if (typeof chrome !== "undefined" && chrome.runtime) {
      await loadDebugLogs();
      await loadBackupStatus();
    }
    settingsReady.value = true;
    await nextTick();
    navigateToHashSection();
    if (typeof chrome !== "undefined" && chrome.storage?.local) {
      desktopPaired.value = await isDesktopPaired();
      desktopStatus.value = desktopPaired.value ? "已配对；AI 请求由 Windows 桌面版处理" : "未配对，使用扩展独立运行";
    }
  } catch { initError.value = "读取设置失败，请重新打开设置页。"; }
  window.addEventListener("scroll", scheduleActiveNavUpdate, { passive: true });
  window.addEventListener("hashchange", navigateToHashSection);
  window.addEventListener("beforeunload", onBeforeUnload);
  document.addEventListener("visibilitychange", flushExcludedDomainsWhenHidden);
});

async function connectDesktop(): Promise<void> {
  if (desktopConnecting.value) return;
  desktopConnecting.value = true;
  desktopStatus.value = "正在连接桌面版并检查旧数据";
  try {
    await saveQueue;
    if (settings.serviceMode === "dsh") throw new Error("桌面版尚不支持 DSH，请先选择企业服务或模型 API。");
    const check = await checkDesktopConnection();
    if (!window.confirm(check.migrationCompletedAt
      ? "重新连接桌面版，补充迁移本地对话和技能，并沿用桌面服务配置。同 ID 技能保留桌面版本，对话保留较新版本。是否继续？"
      : `将本地对话和技能复制到桌面版。桌面已有 ${check.skillCount} 个技能，同 ID 技能保留桌面版本；同 ID 对话保留较新版本。${check.anyMigrationCompleted ? "沿用桌面服务配置。" : "首次迁移会使用扩展服务配置。"}原数据保留。是否继续？`)) {
      desktopStatus.value = "已取消连接，未迁移数据";
      return;
    }
    const response = await chrome.runtime.sendMessage({ type: "yunai:migrateDesktop" }) as
      { ok: boolean; result?: { conversations: number; skills: number; alreadyMigrated: boolean }; error?: string };
    if (!response?.ok) throw new Error(response?.error || "连接失败");
    desktopStatus.value = `迁移核验完成：${response.result?.conversations ?? 0} 段对话、${response.result?.skills ?? 0} 个本地技能；已连接桌面版`;
    desktopPaired.value = true;
    Object.assign(settings, await getSettings());
    userSkills.value = await loadStoredUserSkills();
  } catch (error) {
    desktopStatus.value = error instanceof Error ? `桌面版未连接：${error.message}` : "桌面版未连接";
  } finally {
    desktopConnecting.value = false;
  }
}

async function inspectDesktop(): Promise<void> {
  if (desktopConnecting.value) return;
  desktopConnecting.value = true;
  desktopConnectionChecked.value = false;
  desktopStatus.value = "正在检查桌面连接、配置和技能";
  try {
    const state = await checkDesktopConnection();
    desktopConnectionChecked.value = true;
    desktopStatus.value = `连接检查通过；配置可读取，${state.skillCount} 个技能；${state.migrationCompletedAt ? "本扩展已完成迁移" : "本扩展尚未迁移"}。尚未测试 AI 调用。`;
  } catch (error) {
    desktopStatus.value = error instanceof Error ? `连接检查失败：${error.message}` : "连接检查失败";
  } finally { desktopConnecting.value = false; }
}

async function disconnectDesktop(): Promise<void> {
  if (desktopConnecting.value) return;
  if (!window.confirm("切换为扩展独立运行，并复制桌面服务设置和技能到本扩展。桌面数据保留，桌面端新建的对话仍需在桌面查看。是否继续？")) return;
  desktopConnecting.value = true;
  try {
    await saveQueue.catch(() => undefined);
    const stored = await chrome.storage.local.get(YUNAI_SETTINGS_KEY);
    const [snapshot, skills] = await Promise.all([
      desktopRequest("getSettings"), desktopRequest("getUserSkills")
    ]);
    const validatedSkills = validateDesktopSkills(skills);
    const normalized = mergeDesktopSettings(mergeSettings(stored[YUNAI_SETTINGS_KEY]), snapshot);
    await chrome.storage.local.set({ [DESKTOP_PAIR_KEY]: false, [YUNAI_SETTINGS_KEY]: normalized, [YUNAI_USER_SKILLS_KEY]: validatedSkills });
    desktopPaired.value = false;
    Object.assign(settings, normalized);
    userSkills.value = validatedSkills;
    desktopStatus.value = "已切换为扩展独立运行；桌面数据保留";
  } catch {
    desktopStatus.value = "无法读取桌面配置，未断开配对。请启动桌面版后重试。";
  } finally { desktopConnecting.value = false; }
}

async function disconnectDesktopOffline(): Promise<void> {
  if (desktopConnecting.value || !window.confirm("离线解除配对将使用本地保留的配置、技能和历史，不复制桌面端的新数据。模型 API 密钥可能需要重新填写；桌面数据保留。是否继续？")) return;
  desktopConnecting.value = true;
  try {
    await saveQueue.catch(() => undefined);
    const stored = await chrome.storage.local.get([YUNAI_SETTINGS_KEY, YUNAI_USER_SKILLS_KEY]);
    const localSettings = mergeSettings(stored[YUNAI_SETTINGS_KEY]);
    const localSkills = validateDesktopSkills(stored[YUNAI_USER_SKILLS_KEY] ?? []);
    await chrome.storage.local.set({ [DESKTOP_PAIR_KEY]: false });
    desktopPaired.value = false;
    Object.assign(settings, localSettings);
    userSkills.value = localSkills;
    desktopStatus.value = "已离线解除配对，使用本地保留数据；请检查 AI 服务密钥。桌面数据保留。";
  } catch (error) {
    desktopStatus.value = error instanceof Error ? `离线解除配对失败：${error.message}` : "离线解除配对失败";
  } finally { desktopConnecting.value = false; }
}

onBeforeUnmount(() => {
  window.removeEventListener("scroll", scheduleActiveNavUpdate);
  window.removeEventListener("hashchange", navigateToHashSection);
  window.removeEventListener("beforeunload", onBeforeUnload);
  document.removeEventListener("visibilitychange", flushExcludedDomainsWhenHidden);
  window.cancelAnimationFrame(navScrollFrame);
  window.clearTimeout(navSettlingTimer);
  if (excludedDomainsSaveTimer) void persist();
});

async function persist(): Promise<void> {
  window.clearTimeout(excludedDomainsSaveTimer);
  excludedDomainsSaveTimer = 0;
  const revision = ++saveRevision;
  const snapshot = JSON.parse(JSON.stringify(settings)) as YunaiSettings;
  saving.value = true;
  saved.value = false;
  saveError.value = "";
  saveQueue = saveQueue.catch(() => undefined).then(() => saveSettings(snapshot));
  try {
    await saveQueue;
    if (revision !== saveRevision) return;
    saving.value = false;
    saved.value = true;
    window.setTimeout(() => {
      if (revision === saveRevision) saved.value = false;
    }, 3000);
  } catch (error) {
    if (revision !== saveRevision) return;
    saving.value = false;
    saveError.value = error instanceof Error ? `保存失败：${error.message}` : "保存失败，请重试。";
  }
}

function selectThemeStyle(style: ThemeStyle): void {
  settings.appearance.style = style;
  applyThemeToElement(document.documentElement, settings.appearance);
  void persist();
}

function selectThemeMode(mode: ThemeMode): void {
  settings.appearance.mode = mode;
  applyThemeToElement(document.documentElement, settings.appearance);
  void persist();
}

function openShortcutSettings(): void {
  const url = "chrome://extensions/shortcuts";

  if (chrome.tabs?.create) {
    void chrome.tabs.create({ url }).catch(() => window.open(url, "_blank", "noopener,noreferrer"));
    return;
  }

  window.open(url, "_blank", "noopener,noreferrer");
}

function settingsNavOffset(): number {
  const nav = document.querySelector<HTMLElement>(".settings-nav");
  const style = nav ? getComputedStyle(nav) : null;
  return nav && style?.position === "sticky" ? nav.getBoundingClientRect().height + (parseFloat(style.top) || 0) + 16 : 16;
}

function scrollToSection(id: SettingsSectionId): void {
  activeNavSection.value = id;
  programmaticNavInProgress = true;
  window.clearTimeout(navSettlingTimer);
  window.setTimeout(() => {
    const target = document.getElementById(id);
    target?.style.setProperty("scroll-margin-top", `${settingsNavOffset()}px`);
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
    navSettlingTimer = window.setTimeout(() => {
      programmaticNavInProgress = false;
      updateActiveNavSection();
    }, 620);
  }, 0);
}

function navigateToHashSection(): void {
  const id = window.location.hash.slice(1);
  const section = SETTINGS_SECTION_IDS.find(sectionId => sectionId === id);
  if (section) scrollToSection(section);
  else updateActiveNavSection();
}

function scheduleActiveNavUpdate(): void {
  if (programmaticNavInProgress || navScrollFrame) return;
  navScrollFrame = window.requestAnimationFrame(() => {
    navScrollFrame = 0;
    updateActiveNavSection();
  });
}

function updateActiveNavSection(): void {
  if (programmaticNavInProgress) return;
  if (window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 16) {
    activeNavSection.value = "privacy";
    return;
  }
  const topOffset = settingsNavOffset();
  const visibleSections = SETTINGS_SECTION_IDS
    .map((id) => ({ id, element: document.getElementById(id) }))
    .filter((item): item is { id: SettingsSectionId; element: HTMLElement } => Boolean(item.element));
  const current = visibleSections.filter((item) => item.element.getBoundingClientRect().top <= topOffset + 2).at(-1);
  const nextSection = current?.id ?? visibleSections[0]?.id ?? "general";
  if (activeNavSection.value !== nextSection) {
    activeNavSection.value = nextSection;
  }
}

function updateExcludedDomains(event: Event): void {
  settings.excludedDomains = (event.target as HTMLTextAreaElement).value.split(/[\s,]+/).filter(Boolean);
  window.clearTimeout(excludedDomainsSaveTimer);
  excludedDomainsSaveTimer = window.setTimeout(() => void persist(), 400);
}

function flushExcludedDomains(): void {
  if (excludedDomainsSaveTimer) void persist();
}

function flushExcludedDomainsWhenHidden(): void {
  if (document.visibilityState === "hidden") flushExcludedDomains();
}

async function onWindowModeChange(): Promise<void> {
  await persist();
}

async function onDemoModeChange(): Promise<void> {
  await persist();
}

async function testDshConnection(): Promise<void> {
  dshTesting.value = true;
  dshTestStatus.value = "";
  try {
    const endpoint = settings.dshService.endpoint.trim().replace(/\/+$/u, "");
    if (!endpoint) throw new Error("请先填写 DSH 插件网关地址。");
    const token = settings.dshService.token.trim();
    const response = await fetch(dshHealthUrl(endpoint), {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = (await response.json()) as { sessionCount?: number; sessions?: unknown[] };
    dshTestStatus.value = `网关连接成功 · 会话 ${data.sessionCount ?? data.sessions?.length ?? 0}`;
  } catch (error) {
    dshTestStatus.value = `连接失败：${error instanceof Error ? error.message : String(error)}`;
  } finally {
    dshTesting.value = false;
  }
}

async function onServiceModeChange(): Promise<void> {
  await persist();
}

async function resetPrompts(): Promise<void> {
  if (!window.confirm(`确认恢复${settings.serviceMode === "internal" ? "企业服务" : "模型 API / DSH"} 的全部快捷动作提示词？`)) return;
  if (settings.serviceMode === "internal") {
    settings.internalService.prompts = { ...DEFAULT_PROMPTS };
  } else {
    settings.externalService.prompts = { ...DEFAULT_PROMPTS };
  }
  await persist();
}

async function resetPrompt(action: SelectionAction): Promise<void> {
  activePrompts.value[action] = DEFAULT_PROMPTS[action];
  await persist();
}

const logError = ref("");
async function loadDebugLogs(): Promise<void> {
  logError.value = "";
  try {
    loadingDebugLogs.value = true;
    const response = (await chrome.runtime.sendMessage({
      type: "yunai:getDebugLogs",
      payload: {
        page: debugLogPage.value,
        pageSize: debugLogPageSize
      }
    } satisfies RuntimeMessage)) as {
      ok: boolean;
      logs?: DebugLogEntry[];
      total?: number;
      page?: number;
      pageSize?: number;
      totalPages?: number;
      error?: string;
    };
    debugLogs.value = response.ok ? response.logs ?? [] : [];
    debugLogTotal.value = response.ok ? response.total ?? 0 : 0;
    debugLogPage.value = response.ok ? response.page ?? debugLogPage.value : debugLogPage.value;
    debugLogTotalPages.value = response.ok ? response.totalPages ?? 1 : 1;
    if (!response.ok) logError.value = response.error || "读取日志失败。";
  } catch { logError.value = "读取日志失败，请重试。"; }
  finally { loadingDebugLogs.value = false; }
}

async function clearDebugLogs(): Promise<void> {
  if (!window.confirm("清空本机所有请求调试日志？")) return;
  logError.value = "";
  try {
    const response = (await chrome.runtime.sendMessage({
      type: "yunai:clearDebugLogs"
    } satisfies RuntimeMessage)) as { ok: boolean; error?: string };

    if (response.ok) {
      debugLogPage.value = 1;
      debugLogTotal.value = 0;
      debugLogTotalPages.value = 1;
      debugLogs.value = [];
    } else logError.value = response.error || "清空日志失败。";
  } catch { logError.value = "清空日志失败，请重试。"; }
}

async function changeDebugLogPage(nextPage: number): Promise<void> {
  debugLogPage.value = Math.min(debugLogTotalPages.value, Math.max(1, nextPage));
  await loadDebugLogs();
}

async function clearLocalIndex(): Promise<void> {
  if (!window.confirm("清空本地资料索引？磁盘上的文件将保留。")) return;
  const response = (await chrome.runtime.sendMessage({
    type: "yunai:clearLocalIndex"
  } satisfies RuntimeMessage)) as { ok: boolean; error?: string };
  if (response.ok) {
    localFolderMeta.value = null;
    localFolderError.value = "";
  } else {
    localFolderError.value = response.error ?? "清空本地索引失败。";
  }
}

async function runDiagnostics(): Promise<void> {
  runningDiagnostics.value = true;
  const response = (await chrome.runtime.sendMessage({
    type: "yunai:runDiagnostics"
  } satisfies RuntimeMessage)) as { ok: boolean; report?: DiagnosticReport; error?: string };
  diagnosticReport.value = response.ok
    ? response.report ?? null
    : {
        generatedAt: new Date().toISOString(),
        items: [
          {
            key: "diagnosticError",
            label: "诊断失败",
            value: response.error ?? "诊断失败。",
            description: "运行系统诊断时发生错误，请查看扩展后台控制台获取更多细节。",
            status: "error"
          }
        ]
      };
  runningDiagnostics.value = false;
}

function formatBackupTime(value?: number): string {
  if (!value) return "尚未备份";
  return new Date(value).toLocaleString("zh-CN");
}

function formatBackupBytes(value?: number): string {
  if (!value) return "0 KB";
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(2)} MB`;
}

async function sendBackupMessage(message: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
    throw new Error("请在已加载的芋艿扩展中使用配置备份。");
  }
  const response = (await chrome.runtime.sendMessage(message)) as { ok?: boolean; result?: unknown; error?: string } | undefined;
  if (!response?.ok) throw new Error(response?.error || "操作失败。");
  return (response.result ?? {}) as Record<string, unknown>;
}

async function loadBackupStatus(): Promise<void> {
  if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) return;
  try {
    const result = await sendBackupMessage({ type: "yunai:configBackup:status" });
    backupStatus.value = result as typeof backupStatus.value;
  } catch (error) {
    backupError.value = error instanceof Error ? error.message : String(error);
  }
}

async function saveBackupNow(): Promise<void> {
  backupBusy.value = true;
  backupError.value = "";
  backupMessage.value = "";
  try {
    await sendBackupMessage({ type: "yunai:configBackup:save" });
    await loadBackupStatus();
    backupMessage.value = "已更新本机快照；升级或重新加载后可自动恢复缺失配置。";
  } catch (error) {
    backupError.value = error instanceof Error ? error.message : String(error);
  } finally {
    backupBusy.value = false;
  }
}

async function restoreBackupNow(): Promise<void> {
  backupBusy.value = true;
  backupError.value = "";
  backupMessage.value = "";
  try {
    const result = (await sendBackupMessage({ type: "yunai:configBackup:restore" })) as { restored?: boolean; reason?: string };
    await loadBackupStatus();
    Object.assign(settings, await getSettings());
    userSkills.value = await loadStoredUserSkills().catch(() => []);
    backupMessage.value = result.restored ? `已恢复：${result.reason ?? ""}` : result.reason ?? "当前配置完整，无需恢复。";
  } catch (error) {
    backupError.value = error instanceof Error ? error.message : String(error);
  } finally {
    backupBusy.value = false;
  }
}

async function toggleAutoBackup(): Promise<void> {
  backupError.value = "";
  try {
    await sendBackupMessage({ type: "yunai:configBackup:prefs", payload: { autoBackup: backupStatus.value.autoBackup } });
    backupMessage.value = backupStatus.value.autoBackup ? "已开启自动备份。" : "已关闭自动备份，仍可手动备份。";
  } catch (error) {
    backupError.value = error instanceof Error ? error.message : String(error);
    backupStatus.value.autoBackup = !backupStatus.value.autoBackup;
  }
}

async function exportConfigBackup(): Promise<void> {
  backupBusy.value = true;
  backupError.value = "";
  backupMessage.value = "";
  try {
    const result = (await sendBackupMessage({
      type: "yunai:configBackup:export",
      payload: { includeSecrets: backupIncludeSecrets.value, includeConversations: backupIncludeConversations.value }
    })) as unknown as ConfigSnapshot;
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `yunai-config-${stamp}.json`;
    link.click();
    URL.revokeObjectURL(url);
    const summary = summarizeConfigSnapshot(result);
    backupMessage.value = `已导出配置（${summary.sections.filter((item) => item.included).length} 个分区${summary.conversationCount ? `、${summary.conversationCount} 段对话` : ""}，${formatBackupBytes(summary.totalBytes)}）。`;
  } catch (error) {
    backupError.value = error instanceof Error ? error.message : String(error);
  } finally {
    backupBusy.value = false;
  }
}

async function chooseConfigBackup(event: Event): Promise<void> {
  if (backupBusy.value) return;
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  backupBusy.value = true;
  backupError.value = "";
  backupMessage.value = "";
  backupImport.value = null;
  backupImportMode.value = "merge";
  try {
    const text = await file.text();
    const parsed = JSON.parse(text) as unknown;
    const validation = validateConfigSnapshot(parsed);
    if (!validation.ok) throw new Error(validation.error);
    const snapshot = parsed as ConfigSnapshot;
    backupImport.value = { snapshot, summary: summarizeConfigSnapshot(snapshot), fileName: file.name };
  } catch (error) {
    backupError.value = `配置文件无法读取：${error instanceof Error ? error.message : String(error)}`;
  } finally {
    input.value = "";
    backupBusy.value = false;
  }
}

async function applyConfigBackup(): Promise<void> {
  if (!backupImport.value) return;
  backupBusy.value = true;
  backupError.value = "";
  backupMessage.value = "";
  try {
    const result = (await sendBackupMessage({
      type: "yunai:configBackup:import",
      payload: { snapshot: backupImport.value.snapshot, mode: backupImportMode.value }
    })) as { appliedSections?: string[]; conversations?: { imported?: number } };
    Object.assign(settings, await getSettings());
    userSkills.value = await loadStoredUserSkills().catch(() => []);
    await loadBackupStatus();
    backupMessage.value = `导入完成：${(result.appliedSections ?? []).length} 个配置分区${result.conversations?.imported ? `、${result.conversations.imported} 段对话` : ""}。`;
    backupImport.value = null;
  } catch (error) {
    backupError.value = error instanceof Error ? error.message : String(error);
  } finally {
    backupBusy.value = false;
  }
}

function exportDiagnostics(): void {
  if (!diagnosticReport.value) {
    return;
  }
  const blob = new Blob([JSON.stringify(diagnosticReport.value, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `yunai-diagnostics-${Date.now()}.json`;
  link.click();
  URL.revokeObjectURL(url);
}

function formatDebugLogTime(value: number): string {
  return new Date(value).toLocaleString();
}

function formatDebugLogType(_type: DebugLogEntry["type"]): string {
  return "请求";
}

function formatDebugLogStatus(status: DebugLogEntry["status"]): string {
  const statusMap: Record<DebugLogEntry["status"], string> = {
    start: "开始",
    success: "成功",
    error: "失败",
    stopped: "已停止"
  };
  return statusMap[status];
}

function formatDiagnosticStatus(status: DiagnosticReport["items"][number]["status"]): string {
  const statusMap: Record<NonNullable<DiagnosticReport["items"][number]["status"]>, string> = {
    success: "正常",
    warning: "注意",
    error: "异常",
    info: "信息"
  };
  return status ? statusMap[status] : "信息";
}

function stringifyDebugPayload(value: unknown): string {
  if (value === undefined || value === null || value === "") {
    return "";
  }

  if (typeof value === "string") {
    return value;
  }

  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

async function chooseUrlFolder(): Promise<void> {
  const picker = (window as DirectoryPickerWindow).showDirectoryPicker;

  if (!picker) {
    localFolderError.value = "当前浏览器不支持文件夹选择。";
    return;
  }

  indexingFolder.value = true;
  indexingCancelled = false;
  indexProgress.value = 0;
  localFolderError.value = "";

  try {
    const directory = await picker();
    const results = await collectLocalFolderResults(directory, [], { count: 0 });
    const urlShortcutCount = results.filter((result) => result.source === "urlFolder").length;
    const documentCount = results.filter((result) => result.source === "localFile").length;
    const extensions = Array.from(
      new Set(results.map((result) => result.extension).filter((extension): extension is string => Boolean(extension)))
    ).sort();
    const message: RuntimeMessage = {
      type: "yunai:indexUrlFolder",
      payload: {
        folderName: directory.name,
        results,
        urlShortcutCount,
        documentCount,
        extensions
      }
    };
    const response = (await chrome.runtime.sendMessage(message)) as { ok: boolean; error?: string };

    if (!response.ok) {
      throw new Error(response.error ?? "本地文件夹索引失败。");
    }

    localFolderMeta.value = {
      folderName: directory.name,
      indexedAt: Date.now(),
      count: results.length,
      urlShortcutCount,
      documentCount,
      extensions
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      return;
    }

    localFolderError.value = error instanceof Error ? error.message : "本地文件夹索引失败。";
  } finally {
    indexingFolder.value = false;
  }
}

function startNewUserSkill(): void {
  if (!confirmDiscardSkillDraft()) return;
  editingSkillId.value = null;
  applySkillTemplate({
    id: "",
    name: "",
    description: "",
    aliases: [],
    naturalLanguageTriggers: [],
    world: "ISOLATED",
    allowedMatches: ["https://*.example.com/*"],
    instructions: "# 我的 Skill\n\n说明这个 Skill 的用途、使用方式和注意事项。",
    browserCode: "(async () => {\n  return { ok: true, message: \"执行成功。\" };\n})();"
  });
  captureSkillDraftSnapshot();
  skillEditorOpen.value = true;
  activeSkillFile.value = "skill.json";
  userSkillError.value = "";
  userSkillNotice.value = "";
}


function editUserSkill(skill: StoredUserSkill): void {
  if (!confirmDiscardSkillDraft()) return;
  editingSkillId.value = skill.id;
  applySkillTemplate({
    id: skill.id,
    name: skill.name,
    description: skill.description,
    aliases: skill.aliases,
    naturalLanguageTriggers: skill.naturalLanguageTriggers,
    world: skill.world,
    allowedMatches: skill.allowedMatches,
    schedule: skill.schedule,
    instructions: skill.instructions || `# ${skill.name}\n\n${skill.description}`,
    browserCode: stripUserSkillHeader(skill.code)
  });
  captureSkillDraftSnapshot();
  skillEditorOpen.value = true;
  activeSkillFile.value = "skill.json";
  userSkillError.value = "";
  userSkillNotice.value = "";
}

function applySkillTemplate(value: UserSkillFormValue): void {
  Object.assign(skillDraft, {
    id: value.id,
    name: value.name,
    description: value.description,
    aliasesText: value.aliases.join("\n"),
    triggersText: value.naturalLanguageTriggers.join("\n"),
    allowedMatchesText: value.allowedMatches.join("\n"),
    world: value.world,
    scheduleEnabled: Boolean(value.schedule),
    defaultIntervalMinutes: value.schedule?.defaultIntervalMinutes ?? 10,
    minIntervalMinutes: value.schedule?.minIntervalMinutes ?? 1,
    maxIntervalMinutes: value.schedule?.maxIntervalMinutes ?? 720,
    instructions: value.instructions,
    browserCode: value.browserCode
  });
}

function splitSkillLines(value: string): string[] {
  return value.split(/[\n,，]+/u).map((item) => item.trim()).filter(Boolean);
}

function toSkillFormValue(): UserSkillFormValue {
  return {
    id: skillDraft.id,
    name: skillDraft.name,
    description: skillDraft.description,
    aliases: splitSkillLines(skillDraft.aliasesText),
    naturalLanguageTriggers: splitSkillLines(skillDraft.triggersText),
    world: skillDraft.world,
    allowedMatches: splitSkillLines(skillDraft.allowedMatchesText),
    ...(skillDraft.scheduleEnabled ? {
      schedule: {
        defaultIntervalMinutes: Number(skillDraft.defaultIntervalMinutes),
        minIntervalMinutes: Number(skillDraft.minIntervalMinutes),
        maxIntervalMinutes: Number(skillDraft.maxIntervalMinutes)
      }
    } : {}),
    instructions: skillDraft.instructions,
    browserCode: skillDraft.browserCode
  };
}

async function loadBuiltInSkillCode(skillId: string): Promise<string> {
  const fallback = `// 内置 Skill：${skillId}\n// 当前环境无法读取扩展内置脚本，保存前请补全实现。\n(async () => ({\n  ok: true,\n  message: "请在此编写你的实现。"\n}))();`;
  if (typeof chrome === "undefined" || !chrome.runtime?.getURL) return fallback;
  try {
    const response = await fetch(chrome.runtime.getURL(`skills/${skillId}/browser.js`));
    if (!response.ok) throw new Error(String(response.status));
    return await response.text();
  } catch {
    return fallback;
  }
}

async function loadBuiltInSkillInstructions(skillId: string, fallback: string): Promise<string> {
  if (typeof chrome === "undefined" || !chrome.runtime?.getURL) return fallback;
  try {
    const response = await fetch(chrome.runtime.getURL(`skills/${skillId}/SKILL.md`));
    if (!response.ok) throw new Error(String(response.status));
    const text = (await response.text()).trim();
    return text || fallback;
  } catch {
    return fallback;
  }
}

async function editBuiltInSkill(skill: ReturnType<typeof listBuiltInSkills>[number]): Promise<void> {
  if (!confirmDiscardSkillDraft()) return;
  const draft = buildBuiltInSkillCopyDraft(skill, userSkills.value.map((item) => item.id));
  skillEditorOpen.value = true;
  editingSkillId.value = null;
  activeSkillFile.value = "SKILL.md";
  skillTreeExpanded.value = true;
  skillDraft.id = draft.id;
  skillDraft.name = draft.name;
  skillDraft.description = draft.description;
  skillDraft.aliasesText = draft.aliases.join("\n");
  skillDraft.triggersText = draft.naturalLanguageTriggers.join("\n");
  skillDraft.allowedMatchesText = draft.allowedMatches.join("\n");
  skillDraft.world = draft.world;
  skillDraft.scheduleEnabled = Boolean(draft.schedule);
  skillDraft.defaultIntervalMinutes = draft.schedule?.defaultIntervalMinutes ?? 10;
  skillDraft.minIntervalMinutes = draft.schedule?.minIntervalMinutes ?? 1;
  skillDraft.maxIntervalMinutes = draft.schedule?.maxIntervalMinutes ?? 720;
  const fallbackInstructions = skill.instructions?.trim() || `# ${builtInSkillDisplayName(skill)}\n\n${skill.description}`;
  const [instructions, browserCode] = await Promise.all([
    loadBuiltInSkillInstructions(skill.id, fallbackInstructions),
    loadBuiltInSkillCode(skill.id)
  ]);
  skillDraft.instructions = instructions;
  skillDraft.browserCode = browserCode;
  captureSkillDraftSnapshot();
  userSkillNotice.value = "已载入内置 Skill 的副本草稿；保存后会出现在「我的 Skill」，内置原件不变。";
  userSkillError.value = "";
}

async function saveUserSkillFromEditor(): Promise<void> {
  userSkillError.value = "";
  userSkillNotice.value = "";
  try {
    const value = toSkillFormValue();
    if (!value.browserCode.trim()) throw new Error("browser.js 不能为空。");
    const source = buildUserSkillSource(value);
    const nextSkill = {
      ...parseUserSkillSource(source, "browser.js", "在线编辑器", Date.now()),
      instructions: value.instructions.trim()
    };
    const builtInIds = new Set(listBuiltInSkills().map((skill) => skill.id));
    if (builtInIds.has(nextSkill.id)) throw new Error(`用户 Skill id 不能覆盖内置 Skill：${nextSkill.id}`);
    const duplicate = userSkills.value.find((skill) => skill.id === nextSkill.id && skill.id !== editingSkillId.value);
    if (duplicate) throw new Error(`Skill id 已存在：${nextSkill.id}`);
    const next = editingSkillId.value
      ? userSkills.value.map((skill) => skill.id === editingSkillId.value ? nextSkill : skill)
      : [...userSkills.value, nextSkill];
    await saveStoredUserSkills(next);
    userSkills.value = next;
    editingSkillId.value = nextSkill.id;
    captureSkillDraftSnapshot();
    userSkillNotice.value = `已保存“${nextSkill.name}”，可在对话中输入 @${nextSkill.name} 调用。`;
  } catch (error) {
    userSkillError.value = error instanceof Error ? error.message : "用户 Skill 保存失败。";
  }
}

async function deleteUserSkill(skill: StoredUserSkill): Promise<void> {
  if (!window.confirm(`确认删除“${skill.name}”？`)) return;
  const next = userSkills.value.filter((item) => item.id !== skill.id);
  await saveStoredUserSkills(next);
  userSkills.value = next;
  if (editingSkillId.value === skill.id) {
    skillEditorOpen.value = false;
    editingSkillId.value = null;
  }
  userSkillNotice.value = `已删除“${skill.name}”。`;
}

function openUserScriptsSettings(): void {
  const url = `chrome://extensions/?id=${chrome.runtime.id}`;
  if (chrome.tabs?.create) {
    void chrome.tabs.create({ url }).catch(() => window.open(url, "_blank", "noopener,noreferrer"));
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

function cancelIndexing(): void {
  indexingCancelled = true;
}

async function collectLocalFolderResults(
  directory: FileSystemDirectoryHandle,
  relativePathParts: string[],
  state: { count: number }
): Promise<NavigationSearchResult[]> {
  const results: NavigationSearchResult[] = [];

  for await (const [name, handle] of (directory as IterableDirectoryHandle).entries()) {
    if (indexingCancelled) {
      throw new DOMException("索引已取消", "AbortError");
    }
    if (state.count >= MAX_INDEX_FILES) {
      return results;
    }
    if (handle.kind === "directory") {
      results.push(...(await collectLocalFolderResults(handle, [...relativePathParts, name], state)));
      continue;
    }

    const extension = getFileExtension(name);
    const relativePath = [...relativePathParts, name].join("/");

    const isShortcut = extension === ".url" || extension === ".webloc";
    if (!isShortcut && !LOCAL_FILE_EXTENSION_SET.has(extension)) {
      continue;
    }

    state.count += 1;
    indexProgress.value = state.count;

    if (isShortcut) {
      const shortcut = await buildUrlShortcutResult(handle, name, relativePath);

      if (shortcut) {
        results.push(shortcut);
      }

      continue;
    }

    results.push(await buildLocalFileResult(handle, name, relativePath, relativePathParts, extension));
    if (state.count % 25 === 0) {
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    }
  }

  return results;
}

async function buildUrlShortcutResult(
  handle: FileSystemFileHandle,
  name: string,
  relativePath: string
): Promise<NavigationSearchResult | null> {
  const file = await handle.getFile();
  const text = await file.text();
  const url = parseShortcutUrl(text, name);

  if (!url || !isOpenableUrl(url)) {
    return null;
  }

  const title = name.replace(/\.(url|webloc)$/i, "");
  return {
    id: `urlFolder:${relativePath}`,
    source: "urlFolder",
    title,
    url,
    subtitle: relativePath,
    relativePath,
    extension: getFileExtension(name)
  };
}

async function buildLocalFileResult(
  handle: FileSystemFileHandle,
  name: string,
  relativePath: string,
  directoryPathParts: string[],
  extension: string
): Promise<NavigationSearchResult> {
  const file = await handle.getFile();
  const extractedText = await extractDocumentText(file, extension);
  const directoryUrl = buildDirectoryFileUrl(settings.localRootPath, directoryPathParts);
  const title = name.replace(/\.[^.]+$/i, "");

  return {
    id: `localFile:${relativePath}`,
    source: "localFile",
    title,
    url: directoryUrl,
    subtitle: relativePath,
    relativePath,
    directoryUrl,
    extension,
    excerpt: truncateIndexText(extractedText)
  };
}

function truncateIndexText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_INDEX_TEXT_CHARS);
}

function buildDirectoryFileUrl(rootPath: string, directoryPathParts: string[]): string {
  const root = rootPath.trim();

  if (!root) {
    return "";
  }

  const normalizedRoot = root.replace(/^["']|["']$/g, "").replace(/\\/g, "/").replace(/\/+$/g, "");
  const normalizedParts = directoryPathParts.map((part) => part.replace(/\\/g, "/")).filter(Boolean);
  const combined = [normalizedRoot, ...normalizedParts].join("/");
  return toFileDirectoryUrl(combined);
}

function toFileDirectoryUrl(path: string): string {
  const normalized = path.replace(/\\/g, "/").replace(/\/+$/g, "");
  const encoded = normalized
    .split("/")
    .map((part, index) => (index === 0 && /^[A-Za-z]:$/.test(part) ? part : encodeURIComponent(part)))
    .join("/");

  if (/^[A-Za-z]:\//.test(normalized)) {
    return `file:///${encoded}/`;
  }

  if (normalized.startsWith("/")) {
    return `file://${encoded}/`;
  }

  return `file:///${encoded}/`;
}

function getFileExtension(fileName: string): string {
  const match = fileName.toLowerCase().match(/\.[^.]+$/);
  return match?.[0] ?? "";
}

function parseShortcutUrl(text: string, fileName: string): string {
  if (fileName.toLowerCase().endsWith(".url")) {
    const match = text.match(/^URL=(.+)$/im);
    return match?.[1]?.trim() ?? "";
  }

  const match = text.match(/<key>URL<\/key>\s*<string>([^<]+)<\/string>/i) ?? text.match(/<string>(https?:\/\/[^<]+)<\/string>/i);
  return match?.[1]?.trim() ?? "";
}

function formatIndexedAt(value: number): string {
  return new Date(value).toLocaleString();
}
</script>

<template>
  <main class="settings-shell">
    <p v-if="initError" role="alert">{{ initError }}</p>
    <p v-else-if="!settingsReady" role="status">正在读取设置…</p>
    <section v-else class="settings-panel" aria-label="芋艿设置">
      <header class="profile">
        <div class="avatar yunai-brand-emblem" aria-hidden="true">
          <svg width="32" height="32" viewBox="0 0 128 128" fill="none">
            <path d="M59 34L66.5 56.5L89 64L66.5 71.5L59 94L51.5 71.5L29 64L51.5 56.5L59 34Z" stroke="currentColor" stroke-width="7.5" stroke-linejoin="round"/>
            <path d="M84 30V46M76 38H92" stroke="currentColor" stroke-width="7.5" stroke-linecap="round"/>
          </svg>
        </div>
        <div>
          <p class="eyebrow">yunai</p>
          <h1>芋艿</h1>
          <p class="eyebrow">面向企业网页工作，支持资料阅读、文字改写、字段搬运、状态关注与故障报告。</p>
        </div>
      </header>

      <nav class="settings-nav" aria-label="设置分类">
        <button type="button" :class="{ 'is-active': activeNavSection === 'general' }" @click="scrollToSection('general')">常规</button>
        <button type="button" :class="{ 'is-active': activeNavSection === 'ai-service' }" @click="scrollToSection('ai-service')">AI 服务</button>
        <button type="button" :class="{ 'is-active': activeNavSection === 'conversation' }" @click="scrollToSection('conversation')">窗口与对话</button>
        <button type="button" :class="{ 'is-active': activeNavSection === 'prompt-actions' }" @click="scrollToSection('prompt-actions')">快捷动作</button>
        <button type="button" :class="{ 'is-active': activeNavSection === 'local-data' }" @click="scrollToSection('local-data')">本地资料</button>
        <button type="button" :class="{ 'is-active': activeNavSection === 'page-tools' }" @click="scrollToSection('page-tools')">网页工具</button>
        <button type="button" :class="{ 'is-active': activeNavSection === 'user-skills' }" @click="scrollToSection('user-skills')">技能库</button>
        <button type="button" :class="{ 'is-active': activeNavSection === 'config-backup' }" @click="scrollToSection('config-backup')">配置备份</button>
        <button type="button" :class="{ 'is-active': activeNavSection === 'developer' }" @click="scrollToSection('developer')">高级与维护</button>
        <button type="button" :class="{ 'is-active': activeNavSection === 'privacy' }" @click="scrollToSection('privacy')">隐私说明</button>
      </nav>

      <section id="general" class="section settings-anchor">
        <div class="section-heading">
          <h2>常规</h2>
          <button v-if="!showSetup" type="button" class="compact-button" @click="settings.onboarding.dismissed = false; persist()">展开首次使用指引</button>
        </div>
        <div v-if="showSetup" class="card form-card workflow-card setup-card">
          <div class="section-heading"><h3>首次使用 · {{ setupProgress.done }}/{{ setupProgress.total }}</h3><button type="button" class="compact-button" @click="settings.onboarding.dismissed = true; persist()">收起指引</button></div>
          <p class="row-hint">按以下步骤配置并试用，完成后勾选以记录进度。</p>
          <label v-for="step in DEFAULT_ONBOARDING_STEPS" :key="step.id" class="row setup-step"><input type="checkbox" :checked="settings.onboarding.completed.includes(step.id)" @change="toggleSetupStep(step.id)" /><span><strong>{{ step.title }}</strong><small class="row-hint">{{ step.description }}</small></span></label>
          <button type="button" class="primary-button" @click="scrollToSection('ai-service')">配置 AI 服务</button>
        </div>
        <p class="page-tools-intro">先配置 AI 服务，再在业务页面试用选中文字、总结和截图识别。Windows 桌面配对为高级可选项。</p>
        <div class="card form-card">
          <div class="field">
            <span>主题模板</span>
            <div class="yunai-style-grid" role="group" aria-label="主题模板">
              <button
                v-for="item in THEME_STYLE_OPTIONS"
                :key="item.id"
                type="button"
                class="yunai-style-card"
                :class="{ 'is-active': settings.appearance.style === item.id }"
                :aria-pressed="settings.appearance.style === item.id"
                @click="selectThemeStyle(item.id)"
              >
                <span class="yunai-style-swatch" aria-hidden="true">
                  <i v-for="(color, idx) in item.swatches" :key="idx" :style="{ background: color }"></i>
                </span>
                <strong>{{ item.label }}</strong>
                <small>{{ item.subtitle }}</small>
              </button>
            </div>
            <small>提供 Antigravity（默认）、Codex、Claude 三版主题配色与圆角字体风格，切换后全端同步生效。</small>
          </div>
          <div class="row">
            <div>
              <span class="row-title">深色模式</span>
              <span class="row-hint">支持浅色、深色或根据系统主题自动切换</span>
            </div>
            <div class="yunai-mode-switch" role="radiogroup" aria-label="深色模式">
              <button
                v-for="mode in THEME_MODE_OPTIONS"
                :key="mode.id"
                type="button"
                role="radio"
                :class="{ 'is-active': settings.appearance.mode === mode.id }"
                :aria-checked="settings.appearance.mode === mode.id"
                @click="selectThemeMode(mode.id)"
              >
                <span class="yunai-mode-dot" aria-hidden="true"></span>{{ mode.label }}
              </button>
            </div>
          </div>
        </div>
      </section>

      <section id="ai-service" class="section settings-anchor">
        <h2>AI 服务</h2>
        <div class="card form-card">
          <div class="field">
            <span>接入方式</span>
            <div class="service-network-control" :class="{ 'is-external': settings.serviceMode !== 'internal' }">
              <div>
                <strong>{{ serviceModeLabel }}</strong>
                <small>{{ serviceModeHint }}</small>
              </div>
              <select v-model="settings.serviceMode" aria-label="选择 AI 服务" @change="onServiceModeChange">
                <option value="internal">企业服务</option>
                <option value="external">模型 API</option>
                <option value="dsh">DSH Agent</option>
              </select>
            </div>
            <p v-if="desktopPaired && settings.serviceMode === 'dsh'" class="row-hint">Windows 桌面配对尚不支持 DSH，请在高级与维护中断开配对后使用。</p>
            <small>三种接入方式配置独立保存，按当前所选方式发起请求。</small>
          </div>

          <template v-if="settings.serviceMode === 'internal'">
            <label class="field">
              <span>企业流式接口地址</span>
              <input
                v-model.trim="settings.internalService.serviceUrl"
                type="url"
                placeholder="https://ai.example.com/service_run_stream"
                @change="persist"
              />
              <small>使用内网标准 POST 流式协议，无需额外鉴权。</small>
            </label>
          </template>

          <template v-else-if="settings.serviceMode === 'external'">
            <label class="field">
              <span>API 格式</span>
              <select v-model="settings.externalService.format" @change="persist">
                <option v-for="format in externalFormats" :key="format.id" :value="format.id">{{ format.label }}</option>
              </select>
              <small>{{ externalFormats.find((format) => format.id === settings.externalService.format)?.hint }}</small>
            </label>
            <label class="field">
              <span>模型 API 地址</span>
              <input
                v-model.trim="activeExternalProfile.endpoint"
                type="url"
                placeholder="https://api.example.com/v1/chat/completions"
                @change="persist"
              />
              <small v-if="settings.externalService.format === 'gemini'">地址中的 <code>{model}</code> 将自动替换为下方模型名称。</small>
              <small v-else>不同 API 格式的地址、密钥与模型独立保存。</small>
            </label>
            <label class="field">
              <span>API Key</span>
              <input
                v-model.trim="activeExternalProfile.apiKey"
                type="password"
                autocomplete="new-password"
                placeholder="填写所选服务的 API Key"
                @change="persist"
              />
              <small>仅保存在本地扩展存储，不会写入请求日志。</small>
            </label>
            <label class="field">
              <span>模型</span>
              <input
                v-model.trim="activeExternalProfile.model"
                type="text"
                list="external-model-options"
                placeholder="例如 gpt-4o-mini"
                @change="persist"
              />
              <datalist id="external-model-options">
                <option v-for="model in activeExternalModelOptions" :key="model" :value="model"></option>
              </datalist>
              <small>可选择推荐模型或手动输入目标模型标识。</small>
            </label>
          </template>
          <template v-else>
            <label class="field">
              <span>DSH 插件网关</span>
              <input
                v-model.trim="settings.dshService.endpoint"
                type="url"
                placeholder="http://127.0.0.1:3080/yunai"
                @change="persist"
              />
              <small>填写到 <code>/yunai</code> 为止；插件需在 DSH 侧安装并重启后生效。</small>
            </label>
            <label class="field">
              <span>访问 Token</span>
              <input
                v-model.trim="settings.dshService.token"
                type="password"
                autocomplete="new-password"
                placeholder="与插件 cordis.patch.yml 中的 token 一致"
                @change="persist"
              />
              <small>仅保存在本扩展本地存储；请求通过 Bearer Token 访问所配置的 DSH 网关。</small>
            </label>
            <div class="row">
              <div>
                <span class="row-title">连接测试</span>
                <span class="row-hint">{{ dshTestStatus || "检查网关是否可达、Token 是否有效" }}</span>
              </div>
              <button type="button" class="compact-button" :disabled="dshTesting" @click="testDshConnection">
                {{ dshTesting ? "测试中" : "测试连接" }}
              </button>
            </div>
            <label class="row">
              <div><span class="row-title">允许 DSH 请求读取页面</span><span class="row-hint">需同时在网关启用。每次读取前，选择页面、预览正文并确认发送。</span></div>
              <input v-model="settings.dshService.browserReadEnabled" type="checkbox" class="switch" aria-label="允许 DSH 请求读取页面" @change="persist" />
            </label>
            <div class="row">
              <div>
                <span class="row-title">切换对话时自动归档</span>
                <span class="row-hint">归档上一会话并停止其任务；历史保留，恢复旧对话时取消归档</span>
              </div>
              <input
                aria-label="切换对话时自动归档" v-model="settings.dshService.archivePrevious"
                type="checkbox"
                class="switch"
                @change="persist"
              />
            </div>
            <label class="field">
              <span>工作目录（可选）</span>
              <input
                v-model.trim="settings.dshService.cwd"
                type="text"
                placeholder="/data/workspace"
                @change="persist"
              />
              <small>任务默认工作目录，留空使用网关配置；文件访问范围由 DSH 权限配置决定。</small>
            </label>
          </template>

          <div class="row">
            <div>
              <span class="row-title">离线示例</span>
              <span class="row-hint">不连接外部服务，使用本地示例回答</span>
            </div>
            <input
              aria-label="离线示例" v-model="settings.demoMode"
              type="checkbox"
              class="switch"
              @change="onDemoModeChange"
            />
          </div>
        </div>
      </section>

      <section id="conversation" class="section settings-anchor">
        <h2>窗口与对话</h2>
        <div class="card">
          <div class="row">
            <div>
              <span class="row-title">窗口显示方式</span>
              <span class="row-hint">选择在页面内以可拖拽浮窗或右侧固定栏呈现对话面板</span>
            </div>
            <select aria-label="窗口显示方式" v-model="settings.windowMode" @change="onWindowModeChange">
              <option value="floating">全局浮窗</option>
              <option value="side">页内侧栏</option>
            </select>
          </div>
          <div class="row">
            <div>
              <span class="row-title">选中文字后显示快捷按钮</span>
              <span class="row-hint">在网页中划词后展示快捷入口，一键触发解释、总结或翻译</span>
            </div>
            <input
              aria-label="选中文字后显示快捷按钮" v-model="settings.showSelectionButton"
              type="checkbox"
              class="switch"
              @change="persist"
            />
          </div>
          <div class="row">
            <div>
              <span class="row-title">芋艿悬浮按钮</span>
              <span class="row-hint">在业务页面侧边保留常驻入口，支持上下拖拽停靠</span>
            </div>
            <input
              aria-label="芋艿悬浮按钮" v-model="settings.floatingButtonEnabled"
              type="checkbox"
              class="switch"
              @change="persist"
            />
          </div>
        </div>
        <div class="card">
          <div class="row">
            <div>
              <span class="row-title">对话快捷键</span>
              <span class="row-hint">直接打开芋艿对话并聚焦输入框；点击右侧按键进入设置</span>
            </div>
            <button type="button" class="shortcut-button" title="设置对话快捷键" @click="openShortcutSettings">
              <kbd>{{ shortcutLabels["yunai-chat"] }}</kbd>
            </button>
          </div>
          <div class="row">
            <div>
              <span class="row-title">选中文字处理快捷键</span>
              <span class="row-hint">读取主动选中的文字；可在浏览器快捷键设置中调整</span>
            </div>
            <button type="button" class="shortcut-button" title="设置选中文字处理快捷键" @click="openShortcutSettings">
              <kbd>{{ shortcutLabels["yunai-analyze"] }}</kbd>
            </button>
          </div>
          <div class="row">
            <div>
              <span class="row-title">截图识别快捷键</span>
              <span class="row-hint">截取当前屏幕并圈选识别；点击右侧按键进入扩展快捷键设置</span>
            </div>
            <button type="button" class="shortcut-button" title="设置截图识别快捷键" @click="openShortcutSettings">
              <kbd>{{ shortcutLabels["yunai-explore"] }}</kbd>
            </button>
          </div>
        </div>
        <div class="card form-card">
          <label class="field">
            <span>站点排除规则</span>
            <textarea
              :value="settings.excludedDomains.join('\n')"
              rows="4"
              placeholder="bank.example.com&#10;admin.example.com"
              @input="updateExcludedDomains"
              @blur="flushExcludedDomains"
            ></textarea>
            <small>每行一个域名；匹配域名及其子域名将不注入悬浮 UI、划词采集和正文读取。</small>
          </label>
        </div>
      </section>

      <section id="prompt-actions" class="section settings-anchor">
        <div class="section-heading">
          <h2>快捷动作</h2>
          <button type="button" class="compact-button" @click="resetPrompts">
            <RotateCcw :size="16" />
            恢复默认
          </button>
        </div>
        <div class="card form-card">
          <div class="field prompt-field">
            <span class="prompt-label-row"><label for="prompt-custom">自定义提示词</label><button type="button" class="prompt-reset-button" aria-label="恢复自定义提示词默认值" :disabled="activePrompts.custom === DEFAULT_PROMPTS.custom" @click="resetPrompt('custom')">恢复此项</button></span>
            <small>默认为空，可填写需要模型遵循的自定义提示词</small>
            <textarea id="prompt-custom" v-model="activePrompts.custom" rows="5" @change="persist"></textarea>
          </div>
          <details class="other-prompts">
            <summary>其他快捷动作提示词 <small>解释、总结、翻译、扩写、缩写</small></summary>
          <div v-for="action in otherPromptActions" :key="action.id" class="field prompt-field">
            <span class="prompt-label-row"><label :for="`prompt-${action.id}`">{{ action.label }}提示词</label><button type="button" class="prompt-reset-button" :aria-label="`恢复${action.label}提示词默认值`" :disabled="activePrompts[action.id] === DEFAULT_PROMPTS[action.id]" @click="resetPrompt(action.id)">恢复此项</button></span>
            <small>{{ action.hint }}</small>
            <textarea
              :id="`prompt-${action.id}`"
              v-model="activePrompts[action.id]"
              rows="5"
              @change="persist"
            ></textarea>
          </div>
          </details>
          <small v-pre class="prompt-isolation-hint">变量写法：{{title}}、{{domain}}、{{date}}、{{action}}、{{source}}</small>
          <small class="prompt-isolation-hint">当前编辑：{{ settings.serviceMode === "internal" ? "企业服务提示词" : "模型 API / DSH 共用提示词" }}。切换 AI 服务后可编辑对应提示词。</small>
        </div>
        <h3 class="subsection-title">站点默认动作</h3>
        <p class="row-hint">仅设置选区面板的默认动作，不读取页面、不自动发送。子域名沿用最具体的匹配配置。</p>
        <div class="card form-card workflow-card">
          <label class="field"><span>站点域名</span><input v-model="siteHostname" placeholder="oa.example.com" /></label>
          <label class="field"><span>默认动作</span><select v-model="siteDefaultAction"><option v-for="action in promptActions" :key="action.id" :value="action.id">{{ action.label }}</option></select></label>
          <button type="button" class="primary-button" @click="saveSitePreference">保存站点偏好</button><p role="status" class="row-hint">{{ sitePreferenceMessage }}</p>
          <div v-for="item in settings.siteActionPreferences" :key="item.hostname" class="row"><span>{{ item.hostname }} · {{ promptActions.find(action => action.id === item.defaultAction)?.label }}</span><button type="button" class="compact-button" @click="settings.siteActionPreferences = settings.siteActionPreferences.filter(value => value.hostname !== item.hostname); persist()">移除</button></div>
        </div>
      </section>

      <section id="local-data" class="section settings-anchor">
        <h2>本地资料</h2>
        <div class="card form-card">
          <div class="row index-config-row">
            <div class="index-config-copy">
              <span class="row-title">本地文件夹索引</span>
              <span class="row-hint">
                {{
                  localFolderMeta
                    ? `${localFolderMeta.folderName} · ${localFolderMeta.count} 条 · URL ${localFolderMeta.urlShortcutCount} · 文档 ${localFolderMeta.documentCount} · ${formatIndexedAt(localFolderMeta.indexedAt)}`
                    : "选择包含文档、演示文稿、表格、文本或前端代码文件的文件夹用于 popup 搜索"
                }}
              </span>
              <span v-if="localFolderMeta?.extensions.length" class="row-hint index-extension-list">
                已索引后缀：{{ localFolderMeta.extensions.join("、") }}
              </span>
              <span class="row-hint">支持在弹窗搜索结果中点击“加入上下文”，适用于文档总结、代码释义、文档仿写等场景。</span>
              <span v-if="indexingFolder" class="row-hint">已处理 {{ indexProgress }} 个文件，最多 {{ MAX_INDEX_FILES }} 个</span>
              <span v-if="localFolderError" class="row-error">{{ localFolderError }}</span>
            </div>
            <div class="debug-log-actions index-config-actions">
              <button type="button" class="compact-button" :disabled="indexingFolder" @click="chooseUrlFolder">
                {{ indexingFolder ? "索引中" : "选择" }}
              </button>
              <button v-if="indexingFolder" type="button" class="compact-button" @click="cancelIndexing">取消</button>
              <button type="button" class="compact-button danger-action" @click="clearLocalIndex">清除索引</button>
            </div>
          </div>
          <label class="field">
            <span>本地根路径（可选）</span>
            <input
              v-model.trim="settings.localRootPath"
              type="text"
              placeholder="C:\\Users\\me\\Docs 或 /Users/me/Docs"
              @change="persist"
            />
            <small>用于拼接相对路径或辅助定位本机资料目录。</small>
          </label>
        </div>
      </section>

      <section id="page-tools" class="section settings-anchor">
        <h2>网页工具</h2>
        <p class="page-tools-intro">让日常操作留在业务页面中完成。选择工具查看使用指引，或打开详细配置。</p>
        <div class="card page-tools-list">
          <article v-for="tool in PAGE_TOOL_ENTRIES.filter(entry => entry.id !== 'intranet')" :key="tool.id" class="page-tool-item">
            <span class="page-tool-icon" aria-hidden="true"><component :is="pageToolIcon(tool.id)" :size="18" /></span>
            <div class="page-tool-body">
              <h3>
                {{ tool.title }}
              </h3>
              <p>{{ tool.description }}</p>
            </div>
            <a class="page-tool-link" :href="pageToolUrl(tool.id)" target="_blank" rel="noopener noreferrer" :aria-label="`打开${tool.title}（新标签页）`">打开工具 <span aria-hidden="true">↗</span></a>
          </article>
        </div>
        <div class="card workflow-card">
          <h3>能力增强 · {{ countIntranetFeatures() }} 项</h3>
          <p class="row-hint">查看各模块的接入状态并运行本地示例。能力增强与上方五项工具独立，在工作台中以单独 Tab 展示。</p>
          <a class="secondary-button" :href="pageToolUrl('intranet')" target="_blank" rel="noopener noreferrer">查看能力增强 ↗</a>
        </div>
      </section>

      <section id="user-skills" class="section settings-anchor">
        <div class="section-heading">
          <div>
            <h2>技能库</h2>
            <span class="row-hint">在对话中输入 @ 即可运行内置技能，无需复制。需要调整脚本时，可在此载入副本并保存到“我的技能”。</span>
          </div>
          <div class="debug-log-actions">
            <button type="button" class="compact-button" @click="openUserScriptsSettings">允许用户脚本</button>
          </div>
        </div>

        <div class="skill-library-grid">
          <aside class="card skill-library" aria-label="技能库列表">
            <div class="skill-list-heading skill-builtin-heading">内置技能（{{ allBuiltInSkills.length }}）<span>点击卡片编辑副本</span></div>
            <label class="skill-search">
              <Search :size="16" aria-hidden="true" />
              <input v-model="skillKeyword" type="search" placeholder="搜索名称、用途或别名" aria-label="搜索技能" aria-describedby="skill-search-scope" />
            </label>
            <span id="skill-search-scope" class="skill-search-scope">同时筛选内置技能和我的技能</span>
            <div class="skill-builtin-cards" role="toolbar" aria-label="内置技能" @keydown="navigateSkillCards">
              <p v-if="!visibleBuiltInSkills.length" class="skill-empty">没有匹配的内置技能。</p>
              <button v-for="(skill, index) in visibleBuiltInSkills" :tabindex="index === Math.min(skillTabIndex, visibleBuiltInSkills.length - 1) ? 0 : -1" @focus="skillTabIndex = index" :key="skill.id" type="button" class="skill-template-card skill-builtin-card" @click="editBuiltInSkill(skill)">
                <component :is="builtInSkillIcon(skill.id)" :size="17" aria-hidden="true" />
                <span><strong>{{ builtInSkillDisplayName(skill) }}</strong><small>{{ skill.description }}</small></span>
                <Pencil :size="13" class="skill-builtin-edit" aria-hidden="true" />
              </button>
            </div>

            <div class="skill-list-heading">我的技能（{{ userSkills.length }}）</div>
            <div class="skill-list-scroll skill-mine-scroll">
              <p v-if="!userSkills.length" class="skill-empty">暂无自定义技能，可从上方内置技能载入副本。</p>
              <p v-else-if="!visibleUserSkills.length" class="skill-empty">没有匹配的自定义技能。</p>
              <article v-for="skill in visibleUserSkills" :key="skill.id" class="skill-list-item">
                <button type="button" class="skill-list-main" @click="editUserSkill(skill)">
                  <strong>{{ skill.name }}</strong><small>{{ skill.id }}</small>
                </button>
                <button type="button" title="编辑" aria-label="编辑" @click="editUserSkill(skill)"><Pencil :size="14" /></button>
                <button type="button" title="删除" aria-label="删除" @click="deleteUserSkill(skill)"><Trash2 :size="14" /></button>
              </article>
            </div>
            <button type="button" class="skill-list-add" aria-label="新增 Skill" title="新增 Skill" @click="startNewUserSkill">
              <Plus :size="18" />
            </button>
          </aside>

          <div class="card skill-editor">
            <div v-if="!skillEditorOpen" class="skill-editor-welcome">
              <FileCode2 :size="28" />
              <strong>选择技能查看可编辑副本，或创建自定义技能</strong>
              <span>日常使用请在对话输入框输入 @ 选择技能；此区域供维护者编辑脚本。</span>
            </div>
            <template v-else>
              <div class="skill-editor-header">
                <div><strong>{{ editingSkillId ? `编辑 ${skillDraft.name || editingSkillId}` : "创建用户 Skill" }}{{ skillDraftDirty ? " · 未保存" : "" }}</strong><small>所有用户脚本仍会在运行前请求确认</small></div>
                <div class="debug-log-actions">
                  <button type="button" class="secondary-button" @click="closeSkillEditor">取消</button>
                  <button type="button" class="primary-button" @click="saveUserSkillFromEditor">保存 Skill</button>
                </div>
              </div>
              <div class="skill-editor-body">
                <nav class="skill-file-tree" aria-label="Skill 必要文件">
                  <button type="button" class="skill-tree-root" @click="skillTreeExpanded = !skillTreeExpanded">
                    <ChevronDown v-if="skillTreeExpanded" :size="15" /><ChevronRight v-else :size="15" />
                    {{ skillDraft.id || 'my-skill' }}
                  </button>
                  <div v-if="skillTreeExpanded" class="skill-tree-files">
                    <button type="button" :class="{ 'is-active': activeSkillFile === 'skill.json' }" @click="activeSkillFile = 'skill.json'"><FileJson :size="14" />skill.json</button>
                    <button type="button" :class="{ 'is-active': activeSkillFile === 'SKILL.md' }" @click="activeSkillFile = 'SKILL.md'"><BookOpen :size="14" />SKILL.md</button>
                    <button type="button" :class="{ 'is-active': activeSkillFile === 'browser.js' }" @click="activeSkillFile = 'browser.js'"><FileCode2 :size="14" />browser.js</button>
                  </div>
                </nav>

                <div class="skill-file-editor">
                  <label v-if="activeSkillFile === 'SKILL.md'" class="field skill-code-field">
                    <span>使用说明 <small>SKILL.md</small></span>
                    <textarea v-model="skillDraft.instructions" rows="15" spellcheck="false"></textarea>
                  </label>

                  <div v-else-if="activeSkillFile === 'skill.json'" class="skill-form-grid">
                    <label class="field"><span>Skill ID</span><input v-model.trim="skillDraft.id" placeholder="my-skill" /><small>仅小写字母、数字和短横线</small></label>
                    <label class="field"><span>显示名称</span><input v-model.trim="skillDraft.name" placeholder="例如：刷新业务会话" /></label>
                    <label class="field skill-form-wide"><span>功能说明</span><textarea v-model.trim="skillDraft.description" rows="3"></textarea></label>
                    <label class="field"><span>别名</span><textarea v-model="skillDraft.aliasesText" rows="4" placeholder="每行一个别名"></textarea></label>
                    <label class="field"><span>自然语言触发词</span><textarea v-model="skillDraft.triggersText" rows="4" placeholder="每行一个触发短语"></textarea></label>
                    <label class="field skill-form-wide"><span>允许访问的网站</span><textarea v-model="skillDraft.allowedMatchesText" rows="3" placeholder="https://*.example.com/*"></textarea><small>建议只填写必要业务域名</small></label>
                    <label class="field"><span>运行环境</span><select v-model="skillDraft.world"><option value="ISOLATED">ISOLATED（推荐）</option><option value="MAIN">MAIN（访问页面全局变量）</option></select></label>
                    <label class="field service-network-control"><div><strong>启用定时调度</strong><small>允许用户通过对话设置周期执行</small></div><input aria-label="启用定时调度" v-model="skillDraft.scheduleEnabled" type="checkbox" class="switch" /></label>
                    <div v-if="skillDraft.scheduleEnabled" class="skill-schedule-grid skill-form-wide">
                      <label class="field"><span>默认间隔（分钟）</span><input v-model.number="skillDraft.defaultIntervalMinutes" type="number" min="1" /></label>
                      <label class="field"><span>最小间隔</span><input v-model.number="skillDraft.minIntervalMinutes" type="number" min="1" /></label>
                      <label class="field"><span>最大间隔</span><input v-model.number="skillDraft.maxIntervalMinutes" type="number" min="1" /></label>
                    </div>
                  </div>

                  <label v-else class="field skill-code-field">
                    <span>浏览器脚本 <small>browser.js</small></span>
                    <textarea v-model="skillDraft.browserCode" rows="18" spellcheck="false"></textarea>
                  </label>
                </div>
              </div>
              <div v-if="userSkillNotice || userSkillError" class="skill-editor-feedback">
                <span v-if="userSkillNotice">{{ userSkillNotice }}</span>
                <span v-if="userSkillError" class="row-error">{{ userSkillError }}</span>
              </div>
            </template>
          </div>
        </div>
      </section>

      <section id="config-backup" class="section settings-anchor">
        <h2>配置备份</h2>
        <p class="page-tools-intro">备份服务配置、提示词、技能和网页工具设置。同目录升级可保留配置；重装或更换目录前请导出文件，再在新环境导入。</p>

        <div class="card backup-card">
          <div class="backup-status-row">
            <div class="backup-status-copy">
              <span class="row-title">本机自动快照</span>
              <span class="row-hint">
                {{
                  backupStatus.exists
                    ? `最近备份 ${formatBackupTime(backupStatus.createdAt)} · ${formatBackupBytes(backupStatus.bytes)} · ${backupStatus.sections} 个分区`
                    : "尚未创建快照；开启自动备份后，配置变更会自动写入本机快照。"
                }}
              </span>
              <span class="row-hint">升级或重新加载扩展时，只补齐缺失的配置分区，不覆盖你已有的设置。</span>
            </div>
            <label class="switch-row backup-switch">
              <input aria-label="本机自动快照" v-model="backupStatus.autoBackup" class="switch" type="checkbox" @change="toggleAutoBackup" />
              <span>自动备份</span>
            </label>
          </div>
          <div class="backup-actions">
            <button type="button" class="primary-button" :disabled="backupBusy" @click="saveBackupNow">立即备份</button>
            <button type="button" class="secondary-button" :disabled="backupBusy" @click="restoreBackupNow">从本机快照恢复缺失项</button>
          </div>
        </div>

        <div class="card backup-card backup-file-card">
          <h3>配置文件导入与导出</h3>
          <section class="backup-file-section" aria-label="导出配置">
            <div class="backup-section-head">
              <div>
                <span class="row-title">导出配置文件</span>
                <span class="row-hint">更换扩展目录、重装浏览器或迁移到其他电脑时，用配置文件迁移所包含的配置。</span>
              </div>
            </div>
            <label class="check backup-check"><input v-model="backupIncludeSecrets" type="checkbox" /> 包含服务凭据（API Key、DSH Token 等，文件将含明文）</label>
            <label class="check backup-check"><input v-model="backupIncludeConversations" type="checkbox" /> 同时导出对话历史</label>
            <div class="backup-actions">
              <button type="button" class="primary-button" :disabled="backupBusy" @click="exportConfigBackup">导出配置文件</button>
            </div>
          </section>
          <section class="backup-file-section" aria-label="导入配置">
            <div class="backup-section-head">
              <div>
                <span class="row-title">导入配置文件</span>
                <span class="row-hint">先预览文件内容，再选择合并或按分区替换；只处理文件包含的分区，其他分区保留。</span>
              </div>
            </div>
            <label class="backup-file-picker">
              <input type="file" accept=".json,application/json" aria-label="选择配置文件" :disabled="backupBusy" @change="chooseConfigBackup" />
              <span class="backup-file-button">选择配置文件</span>
              <span class="backup-file-name">{{ backupImport?.fileName || '选择 JSON 文件以预览配置' }}</span>
            </label>
            <div v-if="backupImport" class="backup-preview">
              <h3 class="backup-preview-title">导入预览 · {{ backupImport.fileName }}</h3>
              <p class="row-hint">导出于 {{ formatBackupTime(backupImport.summary.createdAt) }} · 应用版本 {{ backupImport.summary.appVersion || "未知" }} · {{ formatBackupBytes(backupImport.summary.totalBytes) }}</p>
              <ul class="backup-summary">
                <li v-for="section in backupImport.summary.sections.filter((item) => item.included)" :key="section.id">
                  <span>{{ section.label }}</span><strong>{{ section.count }} 项</strong>
                </li>
                <li v-if="backupImport.summary.conversationCount">
                  <span>对话历史</span><strong>{{ backupImport.summary.conversationCount }} 段</strong>
                </li>
              </ul>
              <label class="check backup-check"><input v-model="backupImportMode" type="radio" name="config-import-mode" :disabled="backupBusy" value="merge" /> 合并：保留现有配置，同 ID 项以文件内容更新</label>
              <label class="check backup-check"><input v-model="backupImportMode" type="radio" name="config-import-mode" :disabled="backupBusy" value="replace" /> 覆盖：用文件中的配置替换对应分区</label>
              <div class="backup-actions">
                <button type="button" class="primary-button" :disabled="backupBusy" @click="applyConfigBackup">确认导入</button>
                <button type="button" class="secondary-button" :disabled="backupBusy" @click="backupImport = null">取消</button>
              </div>
            </div>
          </section>
        </div>
        <p v-if="backupMessage" class="row-hint backup-feedback" role="status">{{ backupMessage }}</p>
        <p v-if="backupError" class="row-error" role="alert">{{ backupError }}</p>

        <p class="row-hint backup-note">
          提示：Chrome 按扩展所在目录生成扩展 ID。保持同一个加载目录时，重新加载或升级后配置会自动保留；更换目录或重装前请先导出配置文件。
        </p>
      </section>

      <section id="developer" class="section settings-anchor">
        <h2>高级与维护</h2>
        <div class="card debug-log-card">
          <div class="debug-log-header">
            <div>
              <span class="row-title">系统诊断</span>
              <span class="row-hint">检查版本、OCR、快捷键、存储和本地索引状态。</span>
            </div>
            <div class="debug-log-actions">
              <button type="button" class="compact-button" :disabled="runningDiagnostics" @click="runDiagnostics">
                {{ runningDiagnostics ? "诊断中" : "运行诊断" }}
              </button>
              <button type="button" class="compact-button" :disabled="!diagnosticReport" @click="exportDiagnostics">
                导出报告
              </button>
            </div>
          </div>
          <div v-if="diagnosticReport" class="diagnostic-list">
            <p class="diagnostic-generated">
              生成时间：{{ new Date(diagnosticReport.generatedAt).toLocaleString() }}
            </p>
            <article
              v-for="item in diagnosticReport.items"
              :key="item.key"
              class="diagnostic-item"
              :class="`is-${item.status ?? 'info'}`"
            >
              <div class="diagnostic-item-heading">
                <span class="diagnostic-label">{{ item.label }}</span>
                <span class="diagnostic-status">{{ formatDiagnosticStatus(item.status) }}</span>
              </div>
              <p class="diagnostic-value">{{ stringifyDebugPayload(item.value) || "无" }}</p>
              <p class="diagnostic-description">{{ item.description }}</p>
            </article>
          </div>
        </div>
        <div class="card form-card">
          <div class="row">
            <div>
              <span class="row-title">记录请求日志</span>
              <span class="row-hint">开启后保存最近 7 天的请求记录，包含 DSH 最终回复。</span>
            </div>
            <input
              aria-label="记录请求日志" v-model="settings.debugLog.enabled"
              type="checkbox"
              class="switch"
              @change="persist"
            />
          </div>
          <div class="row">
            <div>
              <span class="row-title">记录完整请求正文</span>
              <span class="row-hint">默认关闭。开启后日志可能包含页面或选区敏感内容。</span>
            </div>
            <input aria-label="记录完整请求正文" v-model="settings.debugLog.includeRequestBody" type="checkbox" class="switch" @change="persist" />
          </div>
          <div class="row">
            <div>
              <span class="row-title">记录其他模型的回复正文</span>
              <span class="row-hint">控制内网及外部模型的回复记录。DSH 最终回复随请求日志保存。</span>
            </div>
            <input aria-label="记录其他模型的回复正文" v-model="settings.debugLog.includeResponseText" type="checkbox" class="switch" @change="persist" />
          </div>
        </div>
        <div class="card debug-log-card">
          <div class="debug-log-header">
            <div>
              <span class="row-title">最近日志</span>
              <span class="row-hint">最多保留 50 条，每页显示 10 条</span>
            </div>
            <div class="debug-log-actions">
              <button type="button" class="compact-button" :disabled="loadingDebugLogs" @click="loadDebugLogs">
                {{ loadingDebugLogs ? "刷新中" : "刷新" }}
              </button>
              <button type="button" class="compact-button danger-action" @click="clearDebugLogs">清空</button>
            </div>
          </div>
          <p v-if="logError" class="row-error" role="alert">{{ logError }}</p>
          <p v-if="!debugLogs.length && !logError && !loadingDebugLogs" class="debug-log-empty">
            暂无日志。开启请求日志并发起请求后即可在这里查看。
          </p>
          <article v-for="log in debugLogs" :key="log.id" class="debug-log-item">
            <div class="debug-log-meta">
              <span>{{ formatDebugLogType(log.type) }}</span>
              <span>{{ formatDebugLogStatus(log.status) }}</span>
              <span>{{ formatDebugLogTime(log.createdAt) }}</span>
              <span v-if="log.action">功能：{{ log.action }}</span>
              <span v-if="log.durationMs !== undefined">耗时：{{ log.durationMs }}ms</span>
              <span v-if="log.statusCode !== undefined">HTTP：{{ log.statusCode }}</span>
            </div>
            <p v-if="log.serviceUrl" class="debug-log-line">URL：{{ log.serviceUrl }}</p>
            <pre v-if="log.requestBody">{{ stringifyDebugPayload(log.requestBody) }}</pre>
            <template v-if="log.responseText"><strong>{{ log.dshFinal ? "DSH 最终回复" : "AI 回复" }}</strong><pre>{{ log.responseText }}</pre></template>
            <p v-if="log.error" class="row-error">{{ log.error }}</p>
          </article>
          <div v-if="debugLogTotal > 0" class="debug-log-pagination">
            <button
              type="button"
              class="compact-button"
              :disabled="loadingDebugLogs || debugLogPage <= 1"
              @click="changeDebugLogPage(debugLogPage - 1)"
            >
              上一页
            </button>
            <span>第 {{ debugLogPage }} / {{ debugLogTotalPages }} 页 · 共 {{ debugLogTotal }} 条</span>
            <button
              type="button"
              class="compact-button"
              :disabled="loadingDebugLogs || debugLogPage >= debugLogTotalPages"
              @click="changeDebugLogPage(debugLogPage + 1)"
            >
              下一页
            </button>
          </div>
        </div>
        <div class="card form-card">
          <div class="row desktop-connection-row">
            <div><span class="row-title">Windows 桌面版</span><span class="row-hint" role="status">{{ desktopStatus }}</span></div>
            <button type="button" class="secondary-button" :disabled="desktopConnecting" @click="inspectDesktop">检查桌面连接</button>
          </div>
          <div class="row"><span class="row-hint">先启动桌面版、安装对应浏览器的连接组件，并在桌面设置中添加本扩展 ID：<code>{{ extensionId || '请在扩展环境查看' }}</code></span></div>
          <div v-if="desktopConnectionChecked" class="row"><span class="row-hint">连接组件、配置读取和技能校验通过；配对后 AI 与历史由桌面版处理。DSH 继续在扩展独立运行时使用。</span></div>
          <div class="row">
            <span class="row-hint">迁移保留原数据，完成读回核验后才启用配对。扩展的 DSH 设置和站点偏好留在本机。</span>
            <button v-if="!desktopPaired" type="button" class="secondary-button desktop-connect-button" :disabled="desktopConnecting" @click="connectDesktop">连接并迁移</button>
            <button v-else type="button" class="compact-button" :disabled="desktopConnecting" @click="disconnectDesktop">断开桌面配对</button>
          </div>
          <div v-if="desktopPaired" class="row">
            <span class="row-hint">桌面无法启动时，可使用本地保留数据恢复扩展独立运行。</span>
            <button type="button" class="compact-button" :disabled="desktopConnecting" @click="disconnectDesktopOffline">离线解除配对</button>
          </div>
        </div>
      </section>

      <section id="privacy" class="section settings-anchor privacy-section">
        <h2>隐私</h2>
        <div class="card privacy-card">
          <div class="privacy-item"><strong>网页与选区</strong><span>仅在你主动发起任务时读取并发送给已配置的 AI 服务。</span></div>
          <div class="privacy-item"><strong>截图识别</strong><span>截图在本机完成 OCR 识别；仅识别出的文字会发送给当前 AI 服务。</span></div>
          <div class="privacy-item"><strong>历史与书签</strong><span>只用于 popup 搜索；不会作为 AI 上下文自动发送。</span></div>
          <div class="privacy-item"><strong>本地文件</strong><span>仅索引你授权的目录，并保存在浏览器本地。</span></div>
        </div>
      </section>

      <footer class="footer-actions">
        <p class="save-status">设置会自动保存</p>
      </footer>
      <div v-if="saving || saved || saveError" class="save-indicator" :class="{ 'is-error': saveError }" role="status" aria-live="polite">
        <span>{{ saving ? "正在保存…" : saveError || "更改已保存" }}</span>
        <button v-if="saveError" type="button" @click="persist">重试</button>
      </div>
    </section>
  </main>
</template>
