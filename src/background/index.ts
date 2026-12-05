import { handleDshBrowserMessage } from "./dshBrowser";
import { registerConversationHistory, executeHistoryRequest, readHistoryRecord, HISTORY_OPERATIONS, type HistoryRuntimeMessage } from "./conversationHistory";
import { assertPageAssistantPayload, assertPageConversation } from "../shared/conversationAccess";
registerConversationHistory();
import { registerBrowserEntry } from "./browserEntry";
registerBrowserEntry();
import { registerFieldTransfer } from "./fieldTransfer";
import { registerMaterialContext } from "./materialContext";
import { validateImageRequest } from "../shared/materialContext";
registerMaterialContext();
registerFieldTransfer();
import { registerInlineEdit } from "./inlineEdit";
registerInlineEdit();
import { registerPageTools } from "./pageTools";
import { registerSiteHelp } from "./siteHelp";
import { registerIncident } from "./incident";
registerPageTools();
registerSiteHelp();
registerIncident();
import {
  YUNAI_LOCAL_FOLDER_META_KEY,
  YUNAI_LOCAL_FOLDER_RESULTS_KEY,
  YUNAI_URL_FOLDER_RESULTS_KEY,
  isOpenableFileUrl,
  isOpenableUrl
} from "../shared/navigationSearch";
import { clearLocalIndexDb, readLocalIndex, replaceLocalIndex } from "../shared/localIndexDb";
import { addRecentTask } from "../shared/recentTasks";
import { importConversations, listAllConversations } from "../shared/conversationHistory";
import { YUNAI_SETTINGS_KEY, getSettings as loadSettings, isDomainExcluded, saveSettings } from "../shared/settings";
import { CONFIG_BACKUP_STORAGE_KEY, type ConfigSnapshot } from "../shared/configBackup";
import {
  applyConfigSnapshot,
  collectConfigSnapshot,
  createChromeConfigAdapter,
  getAutoSnapshotStatus,
  readBackupPrefs,
  restoreMissingConfig,
  saveAutoSnapshot,
  writeBackupPrefs
} from "../shared/configStore";
import type { YunaiSettings } from "../shared/types";
import {
  buildServiceRequest,
  buildServiceText,
  createServiceHttpError,
  getSelectedServiceEndpoint,
  getSelectedServiceLabel,
  parseExternalStreamPayload
} from "../shared/aiService";
import { parseYunaiProtocolPayload } from "../shared/streamProtocol";
import { buildDshPromptRequest } from "../shared/dshService";
import { streamDshResponse } from "./dsh";
import { getDebugLogsPage, clearDebugLogs, appendDebugLog, updateDebugLog, createDebugLogId, sanitizeServiceUrlForLogs } from "./debugLogs";
import { buildIntranetDiagnostics } from "../shared/intranet/diagnosticsPlus";
import { findBuiltInSkill, isSkillUrlAllowed } from "../shared/skills";
import type { BuiltInSkillDefinition, SkillExecutionResponse, SkillOperation } from "../shared/skills";
import { loadStoredUserSkills } from "../shared/userSkills";
import { nativeDesktopRequest, isDesktopPaired } from "../shared/desktopBridge";
import { migrateDesktopData } from "./desktopMigration";
import type { StoredUserSkill } from "../shared/userSkills";
import type {
  AIRequestMessage,
  AIResponseMessage,
  AIStreamPortMessage,
  AIStreamRequestMessage,
  ClipboardReadResult,
  ClipboardRuntimeMessage,
  DiagnosticReport,
  ExternalApiFormat,
  NavigationSearchResult,
  OpenAssistantRuntimeMessage,
  OcrImageRuntimeMessage,
  OcrRuntimeMode,
  RuntimeMessage,
  SelectionReadSource
} from "../shared/types";

const SUMMARY_CHUNK_SIZE = 8000;
const MAX_SUMMARY_CHUNKS = 8;
const SKILL_TASKS_KEY = "yunaiBuiltInSkillTasks";
const SKILL_ALARM_PREFIX = "yunai:skill:";
const MAX_CONSECUTIVE_SKILL_FAILURES = 3;

interface BuiltInSkillTask {
  id: string;
  skillId: string;
  tabId: number;
  pageUrl: string;
  origin: string;
  intervalMinutes: number;
  enabled: boolean;
  createdAt: number;
  lastRunAt?: number;
  nextRunAt?: number;
  lastMessage?: string;
  consecutiveFailures: number;
}

interface StreamAIResult {
  responseText: string;
  statusCode: number;
  requestBody: unknown;
  serviceUrl: string;
}

type StreamPayloadParseResult =
  | {
      type: "content";
      content: string;
    }
  | {
      type: "thinkingDone";
    }
  | {
      type: "final";
    }
  | {
      type: "ignore";
    };

interface StreamParseState {
  ended: boolean;
  hasThinkingDone: boolean;
}

let bookmarkPathCache: Map<string, string> | null = null;
let localSearchCache:
  | Array<{
      result: NavigationSearchResult;
      haystack: string;
    }>
  | null = null;
let localSearchCachePromise: Promise<Array<{ result: NavigationSearchResult; haystack: string }>> | null = null;
let localSearchCacheTimer: ReturnType<typeof setTimeout> | null = null;
const LOCAL_SEARCH_CACHE_TTL_MS = 5 * 60_000;
function touchLocalSearchCache(): void {
  if (localSearchCacheTimer) clearTimeout(localSearchCacheTimer);
  localSearchCacheTimer = setTimeout(() => {
    localSearchCache = null;
    localSearchCacheTimer = null;
  }, LOCAL_SEARCH_CACHE_TTL_MS);
}
const OFFSCREEN_CLOSE_ALARM = "yunai:close-offscreen";
let settingsCache: Promise<YunaiSettings> | null = null;
let offscreenCreationPromise: Promise<void> | null = null;
let ocrRecognitionQueue: Promise<void> = Promise.resolve();
let lastOcrError = "";
let capturePermissionStatus: "unknown" | "granted" | "denied" = "unknown";
const contentScriptInjectionPromises = new Map<number, Promise<void>>();

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "local" && changes[YUNAI_SETTINGS_KEY]) {
    settingsCache = null;
  }
});

chrome.bookmarks.onCreated.addListener(() => {
  bookmarkPathCache = null;
});
chrome.bookmarks.onRemoved.addListener(() => {
  bookmarkPathCache = null;
});
chrome.bookmarks.onChanged.addListener(() => {
  bookmarkPathCache = null;
});
chrome.bookmarks.onMoved.addListener(() => {
  bookmarkPathCache = null;
});
chrome.tabs.onRemoved.addListener((tabId) => {
  contentScriptInjectionPromises.delete(tabId);
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === OFFSCREEN_CLOSE_ALARM) {
    if (chrome.offscreen?.closeDocument) {
      void chrome.offscreen.closeDocument().catch(() => undefined);
    }
    return;
  }
  if (!alarm.name.startsWith(SKILL_ALARM_PREFIX)) return;
  void runScheduledBuiltInSkill(decodeURIComponent(alarm.name.slice(SKILL_ALARM_PREFIX.length)));
});

chrome.runtime.onStartup.addListener(() => {
  void restoreBuiltInSkillAlarms();
  void restoreMissingConfig(createChromeConfigAdapter()).catch(() => undefined);
});

chrome.runtime.onInstalled.addListener(() => {
  void restoreBuiltInSkillAlarms();
  // 升级或重新加载后：仅补齐缺失的配置分区，不覆盖已有设置。
  void restoreMissingConfig(createChromeConfigAdapter()).catch(() => undefined);
});

// 配置变更后自动写入本机快照（仅监听用户静态配置键，排除高频调试日志与运行时心跳键，避免写放大）。
// 直接 await 存储写入，避免 MV3 Service Worker 在 setTimeout 触发前被回收。
const CONFIG_AUTO_KEYS = ["yunaiSettings", "yunaiUserSkills", "yunaiSiteHelpV1", "yunaiFieldMappingsV1"];
let configAutoRunning = false;
let configAutoPending = false;
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  const keys = Object.keys(changes);
  if (!keys.some((key) => CONFIG_AUTO_KEYS.includes(key))) return;
  if (keys.length === 1 && keys[0] === CONFIG_BACKUP_STORAGE_KEY) return;
  void scheduleAutoConfigSnapshot();
});

async function scheduleAutoConfigSnapshot(): Promise<void> {
  if (configAutoRunning) {
    configAutoPending = true;
    return;
  }
  const adapter = createChromeConfigAdapter();
  const prefs = await readBackupPrefs(adapter);
  if (!prefs.autoBackup) return;
  configAutoRunning = true;
  try {
    await saveAutoSnapshot(adapter, {
      appVersion: chrome.runtime.getManifest().version,
      extensionId: chrome.runtime.id
    });
  } catch {
    // 自动备份失败不应影响正常配置保存；下次变更会重试。
  } finally {
    configAutoRunning = false;
    if (configAutoPending) {
      configAutoPending = false;
      void scheduleAutoConfigSnapshot();
    }
  }
}

function isExtensionPageSender(sender: chrome.runtime.MessageSender): boolean {
  return sender.id === chrome.runtime.id && Boolean(sender.url?.startsWith(chrome.runtime.getURL("")));
}

function getSettings(): Promise<YunaiSettings> {
  settingsCache ??= loadSettings().catch((error) => {
    settingsCache = null;
    throw error;
  });
  return settingsCache;
}

chrome.commands.onCommand.addListener((command) => {
  if (command !== "yunai-explore" && command !== "yunai-chat" && command !== "yunai-analyze") {
    return;
  }

  if (command === "yunai-explore") {
    void captureScreenshotExplore();
    return;
  }

  if (command === "yunai-analyze") {
    void sendAnalyzeAssistantMessage();
    return;
  }

  void sendOpenAssistantMessage("chat");
});

// 仅发起该工具调用的文档可以回答；断开或完成请求后回执失效。
const pendingDshReplies = new Map<string, AbortSignal>();
function replyKey(documentId: string, sessionId: string, callId: string, approval: boolean): string {
  return JSON.stringify([documentId, sessionId, callId, approval]);
}

chrome.runtime.onMessage.addListener((message: RuntimeMessage, sender, sendResponse) => {
  if (!message || sender.id !== chrome.runtime.id ||
      (["yunai:getDebugLogs", "yunai:clearDebugLogs", "yunai:runDiagnostics", "yunai:indexUrlFolder", "yunai:clearLocalIndex", "yunai:runAction", "yunai:searchNavigation", "yunai:openSearchResult", "yunai:configBackup:status"].includes(message.type) && !isExtensionPageSender(sender))) {
    sendResponse({ ok: false, error: "消息来源无效。" }); return false;
  }
  if (["yunai:captureScreenshotExplore", "yunai:readActiveSelection", "yunai:collectTabFrameTexts", "yunai:dshArchive", "yunai:executeBuiltInSkill"].includes(message.type) &&
      !isExtensionPageSender(sender) && (sender.frameId ?? 0) !== 0) {
    sendResponse({ ok: false, error: "仅允许顶层页面或扩展页执行此操作。" }); return false;
  }
  if (message.type === "yunai:dshAnswer" || message.type === "yunai:dshApproval") {
    const key = replyKey(sender.documentId ?? "", message.payload.sessionId, message.payload.callId, message.type === "yunai:dshApproval");
    if (!sender.documentId || !pendingDshReplies.has(key)) {
      sendResponse({ ok: false, error: "本次交互已结束或不属于当前页面。" }); return false;
    }
  }
  if (message.type === "yunai:desktopBridge") {
    const isExtensionPage = sender.url?.startsWith(chrome.runtime.getURL("")) ?? false;
    if (sender.id !== chrome.runtime.id ||
      (["saveSettings", "saveUserSkills", "updateConversationMeta"].includes(message.payload.operation) && !isExtensionPage) || ![
      "ping", "getSettings", "saveSettings", "getConversation", "saveConversation", "searchConversations",
      "updateConversationMeta", "getUserSkills", "saveUserSkills", "updateFloatingPosition"
    ].includes(message.payload.operation)) {
      sendResponse({ ok: false, error: "不允许的桌面操作。" }); return false;
    }
    const operation = HISTORY_OPERATIONS.includes(message.payload.operation)
      ? executeHistoryRequest({ type: `yunai:${message.payload.operation}`, payload: message.payload.data } as HistoryRuntimeMessage, sender)
      : nativeDesktopRequest(message.payload.operation, message.payload.data);
    void operation
      .then((result) => sendResponse({
        ok: true,
        result: message.payload.operation === "getSettings" && !isExtensionPage
          ? withoutApiKeys(result as YunaiSettings) : result
      }))
      .catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "桌面版未连接。" }));
    return true;
  }
  if (message.type === "yunai:migrateDesktop") {
    if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(""))) {
      sendResponse({ ok: false, error: "消息来源无效。" }); return false;
    }
    void migrateDesktopData()
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "迁移失败。" }));
    return true;
  }
  if (message.type === "yunai:updateFloatingPosition") {
    const side = message.payload?.side === "left" ? "left" : "right";
    const y = Number.isFinite(message.payload?.y) ? Math.max(0, Math.round(message.payload.y)) : 92;
    void (async () => {
      const current = await getSettings();
      await saveSettings({ ...current, floatingIconPosition: { side, y } });
    })()
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === "yunai:saveRecentTask") {
    void addRecentTask(message.payload)
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === "yunai:configBackup:status") {
    void getAutoSnapshotStatus(createChromeConfigAdapter())
      .then((status) => sendResponse({ ok: true, result: status }))
      .catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "读取备份状态失败。" }));
    return true;
  }

  if (message.type === "yunai:configBackup:export") {
    if (!isExtensionPageSender(sender)) {
      sendResponse({ ok: false, error: "仅允许在扩展设置页导出配置。" });
      return false;
    }
    void (async () => {
      const adapter = createChromeConfigAdapter();
      const conversations = message.payload.includeConversations ? await listAllConversations() : undefined;
      return collectConfigSnapshot(adapter, {
        includeSecrets: message.payload.includeSecrets,
        conversations,
        appVersion: chrome.runtime.getManifest().version,
        extensionId: chrome.runtime.id
      });
    })()
      .then((snapshot) => sendResponse({ ok: true, result: snapshot }))
      .catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "导出配置失败。" }));
    return true;
  }

  if (message.type === "yunai:configBackup:import") {
    if (!isExtensionPageSender(sender)) {
      sendResponse({ ok: false, error: "仅允许在扩展设置页导入配置。" });
      return false;
    }
    void (async () => {
      const adapter = createChromeConfigAdapter();
      const snapshot = message.payload.snapshot as ConfigSnapshot;
      const applied = await applyConfigSnapshot(adapter, snapshot, { mode: message.payload.mode });
      let conversations = { imported: 0, skipped: 0 };
      if (Array.isArray(snapshot.conversations) && snapshot.conversations.length) {
        conversations = await importConversations(snapshot.conversations, message.payload.mode);
      }
      return { ...applied, conversations };
    })()
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "导入配置失败。" }));
    return true;
  }

  if (message.type === "yunai:configBackup:save") {
    if (!isExtensionPageSender(sender)) {
      sendResponse({ ok: false, error: "仅允许在扩展设置页创建备份。" });
      return false;
    }
    void saveAutoSnapshot(createChromeConfigAdapter(), {
      appVersion: chrome.runtime.getManifest().version,
      extensionId: chrome.runtime.id
    })
      .then((snapshot) => sendResponse({ ok: true, result: { createdAt: snapshot.createdAt } }))
      .catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "创建备份失败。" }));
    return true;
  }

  if (message.type === "yunai:configBackup:restore") {
    if (!isExtensionPageSender(sender)) {
      sendResponse({ ok: false, error: "仅允许在扩展设置页恢复配置。" });
      return false;
    }
    void restoreMissingConfig(createChromeConfigAdapter())
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "恢复配置失败。" }));
    return true;
  }

  if (message.type === "yunai:configBackup:prefs") {
    if (!isExtensionPageSender(sender)) {
      sendResponse({ ok: false, error: "仅允许在扩展设置页修改备份偏好。" });
      return false;
    }
    void (async () => {
      const adapter = createChromeConfigAdapter();
      if (message.payload?.autoBackup === undefined) return readBackupPrefs(adapter);
      return writeBackupPrefs(adapter, { autoBackup: message.payload.autoBackup });
    })()
      .then((prefs) => sendResponse({ ok: true, result: prefs }))
      .catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "保存备份偏好失败。" }));
    return true;
  }

  if (message.type === "yunai:dshBrowser") {
    void handleDshBrowserMessage(message, sender).then(sendResponse).catch((error: unknown) =>
      sendResponse({ ok: false, error: error instanceof Error ? error.message : "浏览器工具请求失败。" }));
    return true;
  }

  if (message.type === "yunai:dshArchive") {
    if (sender.id !== chrome.runtime.id) {
      sendResponse({ ok: false, error: "消息来源无效。" });
      return false;
    }
    void (async () => {
      const settings = await getSettings();
      if (settings.serviceMode !== "dsh") throw new Error("当前不是 DSH 模式。");
      const base = settings.dshService.endpoint.trim().replace(/\/+$/u, "");
      const token = settings.dshService.token.trim();
      const response = await fetch(`${base}/${message.payload.archived ? "archive" : "unarchive"}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify({ sessionId: message.payload.sessionId })
      });
      const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !data?.ok) throw new Error(data?.error || `DSH 会话归档失败：HTTP ${response.status}`);
      return data;
    })()
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "DSH 会话归档失败。" }));
    return true;
  }

  if (message.type === "yunai:dshAnswer") {
    const dshAnswerKey = replyKey(sender.documentId ?? "", message.payload.sessionId, message.payload.callId, false);
    void (async () => {
      const settings = await getSettings();
      if (settings.serviceMode !== "dsh") throw new Error("当前不是 DSH 模式。");
      const endpoint = `${settings.dshService.endpoint.trim().replace(/\/+$/u, "")}/answer`;
      const token = settings.dshService.token.trim();
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify(message.payload)
      });
      const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !data?.ok) throw new Error(data?.error || `DSH 回答提交失败：HTTP ${response.status}`);
      pendingDshReplies.delete(dshAnswerKey);
      return data;
    })()
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "DSH 回答提交失败。" }));
    return true;
  }

  if (message.type === "yunai:dshApproval") {
    const dshApprovalKey = replyKey(sender.documentId ?? "", message.payload.sessionId, message.payload.callId, true);
    void (async () => {
      const settings = await getSettings();
      if (settings.serviceMode !== "dsh") throw new Error("当前不是 DSH 模式。");
      const endpoint = `${settings.dshService.endpoint.trim().replace(/\/+$/u, "")}/approval`;
      const token = settings.dshService.token.trim();
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        },
        body: JSON.stringify(message.payload)
      });
      const data = (await response.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!response.ok || !data?.ok) throw new Error(data?.error || `DSH 授权提交失败：HTTP ${response.status}`);
      pendingDshReplies.delete(dshApprovalKey);
      return data;
    })()
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error: unknown) => sendResponse({ ok: false, error: error instanceof Error ? error.message : "DSH 授权提交失败。" }));
    return true;
  }

  if (message.type === "yunai:openOptions") {
    void chrome.runtime.openOptionsPage();
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === "yunai:openShortcutSettings") {
    void openShortcutSettings();
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === "yunai:openAssistant") {
    void openCurrentPageAssistant(message)
      .then(() => sendResponse({ ok: true }))
      .catch((error: unknown) => {
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "无法打开当前页助手。"
        });
      });
    return true;
  }

  if (message.type === "yunai:getDebugLogs") {
    if (!isExtensionPageSender(sender)) { sendResponse({ ok: false, error: "请在扩展设置页查看调试日志。" }); return false; }
    void getDebugLogsPage(message.payload?.page, message.payload?.pageSize)
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error: unknown) => {
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "读取调试日志失败。"
        });
      });
    return true;
  }

  if (message.type === "yunai:clearDebugLogs") {
    void clearDebugLogs()
      .then(() => sendResponse({ ok: true }))
      .catch((error: unknown) => {
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "清空调试日志失败。"
        });
      });
    return true;
  }

  if (message.type === "yunai:clearLocalIndex") {
    void Promise.all([
      chrome.storage.local.remove([YUNAI_LOCAL_FOLDER_RESULTS_KEY, YUNAI_LOCAL_FOLDER_META_KEY, YUNAI_URL_FOLDER_RESULTS_KEY]),
      clearLocalIndexDb()
    ])
      .then(() => {
        localSearchCache = [];
        localSearchCachePromise = null;
        sendResponse({ ok: true });
      })
      .catch((error: unknown) =>
        sendResponse({ ok: false, error: error instanceof Error ? error.message : "清空本地索引失败。" })
      );
    return true;
  }

  if (message.type === "yunai:runDiagnostics") {
    void runDiagnostics()
      .then((report) => sendResponse({ ok: true, report }))
      .catch((error: unknown) =>
        sendResponse({ ok: false, error: error instanceof Error ? error.message : "诊断失败。" })
      );
    return true;
  }

  if (message.type === "yunai:executeBuiltInSkill") {
    void executeBuiltInSkillCommand(message.payload, sender.tab, isExtensionPageSender(sender))
      .then(sendResponse)
      .catch((error: unknown) => {
        const errorMessage = error instanceof Error ? error.message : "项目内置 Skill 执行失败。";
        sendResponse({
          ok: false,
          message: errorMessage,
          error: errorMessage,
          skillId: message.payload.skillId,
          operation: message.payload.operation
        } satisfies SkillExecutionResponse);
      });
    return true;
  }

  if (message.type === "yunai:readActiveSelection") {
    void readActiveTabSelection()
      .then((result) => sendResponse({ ok: true, ...result }))
      .catch((error: unknown) => {
        sendResponse({
          ok: false,
          text: "",
          error: error instanceof Error ? error.message : "读取当前选区失败。"
        });
      });
    return true;
  }

  if (message.type === "yunai:collectTabFrameTexts") {
    if (!sender.tab?.id) {
      sendResponse({ ok: false, texts: [] });
      return false;
    }
    void collectTabFrameTexts(sender.tab.id).then((texts) => sendResponse({ ok: true, texts }));
    return true;
  }

  if (message.type === "yunai:frameSelectionChanged") {
    if (!sender.tab?.id || sender.frameId === 0) {
      sendResponse({ ok: true });
      return false;
    }
    const topFrameMessage: RuntimeMessage = {
      type: "yunai:frameSelectionChanged",
      payload: { text: message.payload.text, rect: message.payload.rect }
    };
    void chrome.tabs
      .sendMessage(sender.tab.id, topFrameMessage, { frameId: 0 })
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message.type === "yunai:captureScreenshotExplore") {
    const selectionRect = message.payload?.selectionRect;
    const task = selectionRect ? captureVisibleTabForSelection() : captureScreenshotExplore();
    void task
      .then((imageDataUrl) => sendResponse({ ok: true, imageDataUrl }))
      .catch((error: unknown) => {
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "截图识别失败。"
        });
      });
    return true;
  }

  if (message.type === "yunai:ocrScreenshotSelection") {
    void recognizeScreenshot(message.payload.imageDataUrl)
      .then((text) => {
        lastOcrError = "";
        const normalizedText = text.trim();
        if (!normalizedText) {
          throw new Error("未识别到截图文字。");
        }
        sendResponse({ ok: true, text: normalizedText });
      })
      .catch((error: unknown) => {
        const errorMessage = error instanceof Error ? error.message : "截图识别失败。";
        lastOcrError = errorMessage;
        sendResponse({ ok: false, error: errorMessage });
      });
    return true;
  }

  if (message.type === "yunai:searchNavigation") {
    void searchNavigation(message.payload.query, message.payload.scope)
      .then((results) => sendResponse({ ok: true, results }))
      .catch((error: unknown) => {
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "搜索失败，请稍后重试。"
        });
      });
    return true;
  }

  if (message.type === "yunai:openSearchResult") {
    void openSearchResult(message.payload.url, message.payload.source)
      .then(() => sendResponse({ ok: true }))
      .catch((error: unknown) => {
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "打开结果失败。"
        });
      });
    return true;
  }

  if (message.type === "yunai:indexUrlFolder") {
    void Promise.all([
      replaceLocalIndex(message.payload.results),
      chrome.storage.local.set({
        [YUNAI_LOCAL_FOLDER_META_KEY]: {
          folderName: message.payload.folderName,
          indexedAt: Date.now(),
          count: message.payload.results.length,
          urlShortcutCount: message.payload.urlShortcutCount ?? 0,
          documentCount: message.payload.documentCount ?? 0,
          extensions: message.payload.extensions ?? []
        }
      })
    ])
      .then(() => {
        localSearchCache = buildLocalSearchCache(message.payload.results);
        localSearchCachePromise = null;
        sendResponse({ ok: true });
      })
      .catch((error: unknown) => {
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "本地文件夹索引失败。"
        });
      });
    return true;
  }

  if (message.type !== "yunai:runAction") {
    return false;
  }

  void runAction(message.payload)
    .then(sendResponse)
    .catch((error: unknown) => {
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : "请求失败，请稍后重试。"
      } satisfies AIResponseMessage);
    });

  return true;
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "yunai:streamAction" || port.sender?.id !== chrome.runtime.id) {
    return;
  }

  let disconnected = false;
  let abortController: AbortController | null = null;
  port.onDisconnect.addListener(() => {
    disconnected = true;
    abortController?.abort();
  });

  port.onMessage.addListener((payload: AIStreamRequestMessage | { type: "stop" }) => {
    if (!payload || typeof payload !== "object") { port.postMessage({ type: "error", error: "请求格式无效。" }); return; }
    if ("type" in payload && payload.type === "stop") { abortController?.abort(); return; }
    if ("type" in payload || typeof payload.selectedText !== "string" || !["explain","summarize","translate","expand","condense","custom"].includes(payload.action)) {
      port.postMessage({ type: "error", error: "请求格式无效。" }); return;
    }
    abortController?.abort();
    abortController = new AbortController();
    const currentController = abortController;
    void (async () => {
      if (await isDesktopPaired()) {
        if (payload.image) throw new Error("图片理解暂不支持 Windows 桌面配对，请先切换为扩展独立运行。");
        if ((await getSettings()).serviceMode === "dsh") {
          throw new Error("Windows 桌面配对尚不支持 DSH 通道。请在设置中断开配对后使用 DSH。");
        }
        if (!disconnected) port.postMessage({ type: "start", executionLabel: "Windows 桌面版" });
        await nativeDesktopRequest("streamAction", payload, (event) => {
          if (!disconnected) port.postMessage(event);
        }, currentController.signal);
      } else {
        await streamAction(payload, currentController.signal, (message) => {
          if (disconnected || currentController.signal.aborted && message.type !== "stopped") return;
          if (port.sender?.documentId && (message.type === "interaction" || message.type === "question" || message.type === "approval") && message.batch.sessionId) {
            pendingDshReplies.set(replyKey(port.sender.documentId, message.batch.sessionId, message.batch.callId, message.type === "approval" || message.batch.kind === "approval"), currentController.signal);
          }
          port.postMessage(message);
        }, port.sender);
      }
    })().catch((error: unknown) => {
      if (!disconnected) port.postMessage({ type: "error", error: error instanceof Error ? error.message : "桌面版未连接。" });
    }).finally(() => {
      for (const [key, signal] of pendingDshReplies) if (signal === currentController.signal) pendingDshReplies.delete(key);
      if (abortController === currentController) abortController = null;
    });
  });
});

function withoutApiKeys(settings: YunaiSettings): YunaiSettings {
  const profiles = settings.externalService.profiles;
  return {
    ...settings,
    externalService: { ...settings.externalService, profiles: {
      openai: { ...profiles.openai, apiKey: "" },
      anthropic: { ...profiles.anthropic, apiKey: "" },
      gemini: { ...profiles.gemini, apiKey: "" }
    } },
    dshService: { ...settings.dshService, token: "" }
  };
}

async function executeBuiltInSkillCommand(
  request: { skillId: string; operation: SkillOperation; intervalMinutes?: number; tabId?: number; windowId?: number },
  senderTab?: chrome.tabs.Tab,
  fromExtensionPage = false
): Promise<SkillExecutionResponse> {
  const skill = await findAvailableSkill(request.skillId);
  if (!skill) return skillResponse(request, false, "未找到指定的 Skill。", "Skill 不存在");
  if (skill.runtime !== "browser") {
    return skillResponse(request, false, `当前版本尚未提供 ${skill.runtime} 执行器。`, "执行器不可用");
  }

  const tab = senderTab?.id
    ? senderTab
    : fromExtensionPage && request.tabId
      ? await chrome.tabs.get(request.tabId).catch(() => undefined)
      : (await chrome.tabs.query({
          active: true,
          ...(request.windowId !== undefined && request.windowId >= 0 ? { windowId: request.windowId } : { currentWindow: true })
        }))[0];
  const pageUrl = tab?.url ?? "";
  if (!tab?.id || !isSkillUrlAllowed(skill, pageUrl)) {
    return skillResponse(request, false, "当前页面不在该 Skill 允许执行的范围内。", "页面不受支持");
  }
  const currentSettings = await getSettings();
  if (/^https?:\/\//i.test(pageUrl) && isDomainExcluded(new URL(pageUrl).hostname, currentSettings.excludedDomains)) {
    return skillResponse(request, false, "当前站点已在设置中排除，未执行技能。", "站点已排除");
  }

  const origin = new URL(pageUrl).origin;
  const taskId = getBuiltInSkillTaskId(skill.id, origin);
  if (request.operation === "status") return getBuiltInSkillStatus(skill, taskId);
  if (request.operation === "stop") return stopBuiltInSkill(skill, taskId);

  const execution = await executeBrowserSkill(skill, tab.id, pageUrl);
  if (!execution.ok) {
    return skillResponse(request, false, `首轮执行失败，未创建定时任务：${execution.message}`, execution.message);
  }
  if (request.operation === "run" || !skill.schedule) {
    return skillResponse(request, true, `${skill.name}已执行成功：${execution.message}`);
  }

  const intervalMinutes = clampSkillInterval(skill, request.intervalMinutes);
  const now = Date.now();
  const nextRunAt = now + intervalMinutes * 60_000;
  const task: BuiltInSkillTask = {
    id: taskId,
    skillId: skill.id,
    tabId: tab.id,
    pageUrl,
    origin,
    intervalMinutes,
    enabled: true,
    createdAt: now,
    lastRunAt: now,
    nextRunAt,
    lastMessage: execution.message,
    consecutiveFailures: 0
  };
  await upsertBuiltInSkillTask(task);
  await createBuiltInSkillAlarm(task, true);
  return {
    ok: true,
    skillId: skill.id,
    operation: request.operation,
    lastRunAt: task.lastRunAt,
    nextRunAt: task.nextRunAt,
    message: [
      `${skill.name}已启动。`,
      "",
      `- 当前站点：${origin}`,
      `- 执行间隔：${formatSkillInterval(intervalMinutes)}`,
      `- 首轮执行：成功（${execution.message}）`,
      `- 下次执行：${formatLocalDateTime(nextRunAt)}`,
      "",
      `可输入“停止${skill.name}”结束任务。`
    ].join("\n")
  };
}

async function executeBrowserSkill(
  skill: BuiltInSkillDefinition,
  tabId: number,
  pageUrl: string
): Promise<{ ok: boolean; message: string }> {
  if (!isSkillUrlAllowed(skill, pageUrl)) return { ok: false, message: "当前页面不在允许范围内。" };
  try {
    const results = isStoredUserSkill(skill)
      ? await executeUserSkillCode(skill, tabId)
      : await chrome.scripting.executeScript({
          target: { tabId, frameIds: [0] },
          files: [skill.entry],
          world: skill.world
        });
    const firstResult = results[0] as { result?: unknown; error?: unknown } | undefined;
    const injectionError = typeof firstResult?.error === "string" ? firstResult.error : "";
    if (injectionError) return { ok: false, message: injectionError };
    const result = firstResult?.result;
    if (!isRecord(result)) return { ok: false, message: "脚本没有返回标准执行结果。" };
    const ok = result.ok === true;
    const message = typeof result.message === "string" ? result.message : ok ? "执行成功。" : "执行失败。";
    return { ok, message };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : "脚本注入失败。" };
  }
}

interface UserScriptsExecutionApi {
  getScripts(): Promise<unknown[]>;
  execute(injection: {
    target: { tabId: number; frameIds: number[] };
    js: Array<{ code: string }>;
    world: "USER_SCRIPT" | "MAIN";
    injectImmediately: boolean;
  }): Promise<Array<{ result?: unknown; error?: string }>>;
}

async function executeUserSkillCode(
  skill: StoredUserSkill,
  tabId: number
): Promise<Array<{ result?: unknown; error?: string }>> {
  const api = (chrome as unknown as { userScripts?: UserScriptsExecutionApi }).userScripts;
  if (!api) throw new Error(buildUserScriptsDisabledMessage());
  try {
    await api.getScripts();
  } catch {
    throw new Error(buildUserScriptsDisabledMessage());
  }
  return api.execute({
    target: { tabId, frameIds: [0] },
    js: [{ code: skill.code }],
    world: skill.world === "MAIN" ? "MAIN" : "USER_SCRIPT",
    injectImmediately: true
  });
}

function buildUserScriptsDisabledMessage(): string {
  return "Chrome 尚未允许用户脚本。请打开扩展详情并启用“允许用户脚本”；Chrome 137 及更早版本需在扩展页启用“开发者模式”。";
}

function isStoredUserSkill(skill: BuiltInSkillDefinition): skill is StoredUserSkill {
  return "source" in skill && skill.source === "user" && "code" in skill;
}

async function findAvailableSkill(skillId: string): Promise<BuiltInSkillDefinition | StoredUserSkill | undefined> {
  const builtIn = findBuiltInSkill(skillId);
  if (builtIn) return builtIn;
  return (await loadStoredUserSkills()).find((skill) => skill.id === skillId);
}

async function getBuiltInSkillStatus(
  skill: BuiltInSkillDefinition,
  taskId: string
): Promise<SkillExecutionResponse> {
  const task = (await readBuiltInSkillTasks()).find((item) => item.id === taskId);
  if (!task?.enabled) {
    return { ok: true, skillId: skill.id, operation: "status", message: `${skill.name}当前未运行。` };
  }
  return {
    ok: true,
    skillId: skill.id,
    operation: "status",
    lastRunAt: task.lastRunAt,
    nextRunAt: task.nextRunAt,
    message: [
      `${skill.name}正在运行。`,
      "",
      `- 当前站点：${task.origin}`,
      `- 执行间隔：${formatSkillInterval(task.intervalMinutes)}`,
      `- 最近执行：${task.lastRunAt ? formatLocalDateTime(task.lastRunAt) : "尚未执行"}`,
      `- 最近结果：${task.lastMessage ?? "暂无"}`,
      `- 下次执行：${task.nextRunAt ? formatLocalDateTime(task.nextRunAt) : "等待调度"}`
    ].join("\n")
  };
}

async function stopBuiltInSkill(
  skill: BuiltInSkillDefinition,
  taskId: string
): Promise<SkillExecutionResponse> {
  const tasks = await readBuiltInSkillTasks();
  const existed = tasks.some((item) => item.id === taskId && item.enabled);
  await chrome.alarms.clear(getBuiltInSkillAlarmName(taskId));
  await writeBuiltInSkillTasks(tasks.filter((item) => item.id !== taskId));
  return {
    ok: true,
    skillId: skill.id,
    operation: "stop",
    message: existed ? `${skill.name}已停止，后续不再自动执行。` : `${skill.name}当前未运行。`
  };
}

async function runScheduledBuiltInSkill(taskId: string): Promise<void> {
  const tasks = await readBuiltInSkillTasks();
  const task = tasks.find((item) => item.id === taskId);
  if (!task?.enabled) {
    await chrome.alarms.clear(getBuiltInSkillAlarmName(taskId));
    return;
  }
  const skill = await findAvailableSkill(task.skillId);
  if (!skill) {
    await chrome.alarms.clear(getBuiltInSkillAlarmName(taskId));
    await writeBuiltInSkillTasks(tasks.filter((item) => item.id !== taskId));
    return;
  }

  const tab = await findBuiltInSkillTargetTab(task, skill);
  const currentSettings = await getSettings();
  if (tab?.url && /^https?:\/\//i.test(tab.url) && isDomainExcluded(new URL(tab.url).hostname, currentSettings.excludedDomains)) {
    await chrome.alarms.clear(getBuiltInSkillAlarmName(taskId));
    await writeBuiltInSkillTasks(tasks.map((item) => item.id === taskId ? { ...item, enabled: false, lastMessage: "站点已加入排除规则，定时任务已暂停。" } : item));
    return;
  }
  const execution = tab?.id
    ? await executeBrowserSkill(skill, tab.id, tab.url ?? "")
    : { ok: false, message: "目标站点没有打开的标签页。" };
  const now = Date.now();
  const failures = execution.ok ? 0 : task.consecutiveFailures + 1;
  const enabled = failures < MAX_CONSECUTIVE_SKILL_FAILURES;
  const updated: BuiltInSkillTask = {
    ...task,
    ...(tab?.id ? { tabId: tab.id, pageUrl: tab.url ?? task.pageUrl } : {}),
    enabled,
    lastRunAt: now,
    nextRunAt: enabled ? now + task.intervalMinutes * 60_000 : undefined,
    lastMessage: enabled ? execution.message : `${execution.message}；连续失败 3 次，任务已自动暂停。`,
    consecutiveFailures: failures
  };
  await writeBuiltInSkillTasks(tasks.map((item) => (item.id === taskId ? updated : item)));
  if (!enabled) await chrome.alarms.clear(getBuiltInSkillAlarmName(taskId));
}

async function findBuiltInSkillTargetTab(task: BuiltInSkillTask, skill: BuiltInSkillDefinition): Promise<chrome.tabs.Tab | undefined> {
  const remembered = await chrome.tabs.get(task.tabId).catch(() => undefined);
  if (remembered?.url && getOrigin(remembered.url) === task.origin && isSkillUrlAllowed(skill, remembered.url)) return remembered;
  const tabs = await chrome.tabs.query({});
  return tabs.find((tab) => tab.url && getOrigin(tab.url) === task.origin && isSkillUrlAllowed(skill, tab.url));
}

async function restoreBuiltInSkillAlarms(): Promise<void> {
  const tasks = await readBuiltInSkillTasks();
  await Promise.all(tasks.filter((task) => task.enabled).map((task) => createBuiltInSkillAlarm(task)));
}

async function createBuiltInSkillAlarm(task: BuiltInSkillTask, replace = false): Promise<void> {
  const alarmName = getBuiltInSkillAlarmName(task.id);
  if (!replace && (await chrome.alarms.get(alarmName))) return;
  await chrome.alarms.create(alarmName, {
    delayInMinutes: task.intervalMinutes,
    periodInMinutes: task.intervalMinutes
  });
}

async function readBuiltInSkillTasks(): Promise<BuiltInSkillTask[]> {
  const stored = await chrome.storage.local.get(SKILL_TASKS_KEY);
  const tasks = stored[SKILL_TASKS_KEY];
  return Array.isArray(tasks)
    ? tasks.filter((item): item is BuiltInSkillTask => Boolean(item && typeof item === "object" &&
      typeof item.id === "string" && typeof item.skillId === "string" && typeof item.origin === "string" &&
      Number.isInteger(item.tabId) && Number.isFinite(item.intervalMinutes) && typeof item.enabled === "boolean"))
    : [];
}

async function writeBuiltInSkillTasks(tasks: BuiltInSkillTask[]): Promise<void> {
  await chrome.storage.local.set({ [SKILL_TASKS_KEY]: tasks });
}

async function upsertBuiltInSkillTask(task: BuiltInSkillTask): Promise<void> {
  const tasks = await readBuiltInSkillTasks();
  await writeBuiltInSkillTasks([task, ...tasks.filter((item) => item.id !== task.id)]);
}

function clampSkillInterval(skill: BuiltInSkillDefinition, interval?: number): number {
  const schedule = skill.schedule;
  if (!schedule) return 1;
  const candidate = Number.isFinite(interval) ? Number(interval) : schedule.defaultIntervalMinutes;
  const min = Math.min(schedule.minIntervalMinutes, schedule.maxIntervalMinutes);
  const max = Math.max(schedule.minIntervalMinutes, schedule.maxIntervalMinutes);
  return Math.min(max, Math.max(min, candidate));
}

function skillResponse(
  request: { skillId: string; operation: SkillOperation },
  ok: boolean,
  message: string,
  error?: string
): SkillExecutionResponse {
  return { ok, message, error, skillId: request.skillId, operation: request.operation };
}

function getBuiltInSkillTaskId(skillId: string, origin: string): string {
  return `${skillId}:${origin}`;
}

function getBuiltInSkillAlarmName(taskId: string): string {
  return `${SKILL_ALARM_PREFIX}${encodeURIComponent(taskId)}`;
}

function getOrigin(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
}

function formatSkillInterval(minutes: number): string {
  if (minutes < 1) return `${Math.round(minutes * 60)} 秒`;
  return Number.isInteger(minutes) ? `${minutes} 分钟` : `${minutes.toFixed(1)} 分钟`;
}

function formatLocalDateTime(timestamp: number): string {
  return new Date(timestamp).toLocaleString("zh-CN", { hour12: false });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

async function runAction(payload: AIRequestMessage): Promise<AIResponseMessage> {
  const selectedText = payload.selectedText.trim();

  if (!selectedText) {
    return { ok: false, error: "请先在网页中选中一段文字。" };
  }

  const settings = await getSettings();
  validateImageRequest(settings, payload.image);
  if (payload.image && payload.demoMode) throw new Error("离线示例不能处理图片。");

  if (payload.demoMode ?? settings.demoMode) {
    return {
      ok: true,
      content: buildDemoContent(payload)
    };
  }

  let content = "";
  const controller = new AbortController();
  if (settings.serviceMode === "dsh") {
    const result = await streamDshResponse(settings, payload, controller.signal, (message) => {
      if (message.type === "chunk") content += message.content;
      else if (message.type === "replace") content = message.content;
    });
    content = result.responseText;
  } else {
    await streamAIContent(payload, controller.signal, (message) => {
      if (message.type === "chunk") {
        content += message.content;
      } else if (message.type === "replace") {
        content = message.content;
      }
    });
  }

  return content.trim()
    ? { ok: true, content: content.trim() }
    : { ok: false, error: "AI 服务没有返回可展示的内容。" };
}

async function streamAction(
  payload: AIStreamRequestMessage,
  signal: AbortSignal,
  postMessage: (message: AIStreamPortMessage) => void,
  owner?: chrome.runtime.MessageSender
): Promise<void> {
  const settings = await getSettings();
  validateImageRequest(settings, payload.image);
  if (payload.image && payload.demoMode) throw new Error("离线示例不能处理图片。");
  const selectedText = payload.selectedText.trim();
  const startedAt = Date.now();
  const logId = createDebugLogId();

  if (!selectedText && !(settings.serviceMode === "dsh" && payload.userQuestion?.trim())) {
    postMessage({ type: "error", error: "请先在网页中选中一段文字或打开可读取的网页。" });
    return;
  }

  postMessage({ type: "start", executionLabel: `扩展 · ${getSelectedServiceLabel(settings)}` });

  if (payload.demoMode ?? settings.demoMode) {
    const demoRequestBody = { demoMode: true, action: payload.action, text: buildServiceText(payload) };
    await appendDebugLog({
      id: logId,
      createdAt: startedAt,
      type: "request",
      status: "start",
      action: payload.action,
      serviceUrl: "demo",
      requestBody: demoRequestBody
    });
    try {
      const responseText = await streamDemoContent(payload, signal, postMessage);
      if (signal.aborted) {
        await updateDebugLog(logId, {
          status: "stopped",
          durationMs: Date.now() - startedAt,
          responseText
        });
        postMessage({ type: "stopped", reason: "已停止生成" });
        return;
      }
      await updateDebugLog(logId, {
        status: "success",
        responseText,
        durationMs: Date.now() - startedAt
      });
      postMessage({ type: "done" });
    } catch (error) {
      if (isAbortError(error) || signal.aborted) {
        await updateDebugLog(logId, {
          status: "stopped",
          durationMs: Date.now() - startedAt,
          error: "已停止生成"
        });
        postMessage({ type: "stopped", reason: "已停止生成" });
        return;
      }
      await updateDebugLog(logId, {
        status: "error",
        error: error instanceof Error ? error.message : "离线示例输出失败。",
        durationMs: Date.now() - startedAt
      });
      postMessage({
        type: "error",
        error: error instanceof Error ? error.message : "离线示例输出失败。"
      });
    }
    return;
  }

  if (settings.serviceMode === "dsh") {
    await streamDshAction(payload, signal, postMessage, settings, logId, startedAt, owner);
    return;
  }

  const serviceRequest = buildServiceRequest(settings, payload);
  if (!serviceRequest.endpoint) {
    postMessage({ type: "error", error: "请先在芋艿设置页填写模型服务接口地址，或开启离线示例。" });
    return;
  }

  await appendDebugLog({
    id: logId,
    createdAt: startedAt,
    type: "request",
    status: "start",
    action: payload.action,
    serviceUrl: sanitizeServiceUrlForLogs(serviceRequest.endpoint),
    requestBody: serviceRequest.body
  });

  try {
    const result =
      !payload.image && payload.action === "summarize" && selectedText.length > SUMMARY_CHUNK_SIZE
        ? await streamLongSummary(payload, signal, postMessage)
        : await streamAIContent(payload, signal, postMessage);
    await updateDebugLog(logId, {
      status: "success",
      responseText: result.responseText,
      statusCode: result.statusCode,
      durationMs: Date.now() - startedAt
    });
    postMessage({ type: "done" });
  } catch (error) {
    if (isAbortError(error) || signal.aborted) {
      await updateDebugLog(logId, {
        status: "stopped",
        error: "已停止生成",
        durationMs: Date.now() - startedAt
      });
      postMessage({ type: "stopped", reason: "已停止生成" });
      return;
    }
    await updateDebugLog(logId, {
      status: "error",
      error: error instanceof Error ? error.message : "流式请求失败，请稍后重试。",
      durationMs: Date.now() - startedAt
    });
    postMessage({
      type: "error",
      error: error instanceof Error ? error.message : "流式请求失败，请稍后重试。"
    });
  }
}

async function streamDshAction(
  payload: AIStreamRequestMessage,
  signal: AbortSignal,
  postMessage: (message: AIStreamPortMessage) => void,
  settings: YunaiSettings,
  logId: string,
  startedAt: number,
  owner?: chrome.runtime.MessageSender
): Promise<void> {
  const request = buildDshPromptRequest(settings, payload);
  if (!settings.dshService.endpoint.trim()) {
    postMessage({ type: "error", error: "请先在设置页填写 DSH 插件网关地址。" });
    return;
  }

  await appendDebugLog({
    id: logId,
    createdAt: startedAt,
    type: "request",
    status: "start",
    action: payload.action,
    serviceUrl: sanitizeServiceUrlForLogs(request.endpoint),
    requestBody: request.body
  });

  try {
    const result = await streamDshResponse(settings, payload, signal, postMessage, owner);
    await updateDebugLog(logId, {
      status: "success", dshFinal: true, responseText: result.responseText,
      statusCode: result.statusCode, durationMs: Date.now() - startedAt
    });
    postMessage({ type: "done" });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "DSH 请求失败。";
    await updateDebugLog(logId, {
      status: signal.aborted ? "stopped" : "error", error: reason, durationMs: Date.now() - startedAt
    });
    postMessage(signal.aborted ? { type: "stopped", reason } : { type: "error", error: reason });
  }
}

async function streamLongSummary(
  payload: AIStreamRequestMessage,
  signal: AbortSignal,
  postMessage: (message: AIStreamPortMessage) => void
): Promise<StreamAIResult> {
  const chunks = splitTextIntoChunks(payload.selectedText, SUMMARY_CHUNK_SIZE).slice(0, MAX_SUMMARY_CHUNKS);
  const summaries: string[] = [];

  for (let index = 0; index < chunks.length; index += 1) {
    if (signal.aborted) {
      throw new DOMException("已停止生成", "AbortError");
    }
    postMessage({ type: "status", status: `正在分段提炼长文（${index + 1}/${chunks.length}）…` });
    const result = await streamAIContent(
      {
        ...payload,
        selectedText: `这是全文第 ${index + 1}/${chunks.length} 部分，请提炼供最终汇总使用的事实、结论和关键细节：\n\n${chunks[index]}`,
        userQuestion: undefined
      },
      signal,
      () => undefined
    );
    if (result.responseText.trim()) {
      summaries.push(result.responseText.trim());
    }
  }

  if (!summaries.length) {
    throw new Error("分块总结没有生成可汇总内容。");
  }
  postMessage({ type: "status", status: "正在汇总生成最终总结…" });

  return streamAIContent(
    {
      ...payload,
      selectedText: `以下是按原文顺序生成的分块摘要。请覆盖全部内容，合并重复信息并生成最终全文总结：\n\n${summaries
        .map((summary, index) => `第 ${index + 1} 部分摘要：\n${summary}`)
        .join("\n\n")}`,
      userQuestion: undefined
    },
    signal,
    postMessage
  );
}

function splitTextIntoChunks(text: string, chunkSize: number): string[] {
  const chunks: string[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    let end = Math.min(text.length, cursor + chunkSize);
    if (end < text.length) {
      const paragraphBreak = text.lastIndexOf("\n", end);
      if (paragraphBreak > cursor + chunkSize * 0.6) {
        end = paragraphBreak + 1;
      }
    }
    chunks.push(text.slice(cursor, end));
    cursor = end;
  }
  return chunks;
}

async function streamAIContent(
  payload: AIStreamRequestMessage,
  signal: AbortSignal,
  postMessage: (message: AIStreamPortMessage) => void
): Promise<StreamAIResult> {
  const deadline = new AbortController();
  const cancel = () => deadline.abort();
  if (signal.aborted) cancel(); else signal.addEventListener("abort", cancel, { once: true });
  const timer = setTimeout(cancel, 300_000);
  try { return await readAIContent(payload, deadline.signal, postMessage); }
  catch (error) {
    if (deadline.signal.aborted && !signal.aborted) throw new Error("AI 服务在五分钟内未完成回复，请重试。");
    throw error;
  }
  finally { clearTimeout(timer); signal.removeEventListener("abort", cancel); }
}

async function readAIContent(
  payload: AIStreamRequestMessage,
  signal: AbortSignal,
  postMessage: (message: AIStreamPortMessage) => void
): Promise<StreamAIResult> {
  const settings = await getSettings();
  const serviceRequest = buildServiceRequest(settings, payload);
  const endpoint = serviceRequest.endpoint;

  if (!endpoint) {
    throw new Error("请先在芋艿设置页填写模型服务接口地址。");
  }

  const requestBody = serviceRequest.body;
  let responseText = "";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: serviceRequest.headers,
    body: JSON.stringify(requestBody),
    signal
  });

  if (!response.ok) {
    throw await createServiceHttpError(response);
  }

  if (!response.body) {
    throw new Error("当前浏览器环境不支持流式响应读取。");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  const parseState: StreamParseState = {
    ended: false,
    hasThinkingDone: false
  };

  while (true) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    buffer = flushStreamBuffer(buffer, postMessage, false, parseState, serviceRequest.format, (chunk) => {
      responseText += chunk;
    });
    if (buffer.length > 2_000_000) { await reader.cancel(); throw new Error("服务响应单条消息过大。"); }
    if (parseState.ended) {
      await reader.cancel().catch(() => undefined);
      break;
    }
  }

  const finalText = decoder.decode();
  if (finalText) {
    buffer += finalText;
  }

  if (!parseState.ended) {
    flushStreamBuffer(buffer, postMessage, true, parseState, serviceRequest.format, (chunk) => {
      responseText += chunk;
    });
  }

  return {
    responseText,
    statusCode: response.status,
    requestBody,
    serviceUrl: endpoint
  };
}

function flushStreamBuffer(
  buffer: string,
  postMessage: (message: AIStreamPortMessage) => void,
  force: boolean,
  state: StreamParseState,
  format: "internal" | ExternalApiFormat,
  onChunk?: (content: string) => void
): string {
  if (!buffer) {
    return "";
  }

  if (buffer.includes("\n")) {
    const lines = buffer.split(/\r?\n/);
    const rest = force ? "" : lines.pop() ?? "";

    for (const line of lines) {
      emitStreamChunk(line, postMessage, true, state, format, onChunk);
      if (state.ended) {
        return "";
      }
    }

    return rest;
  }

  const trimmed = buffer.trim();
  if (!force && /^(?:data:\s*)?[\[{]/.test(trimmed) && !/[\]}]$/.test(trimmed)) return buffer;
  const parsed = parseStreamPayload(trimmed, format);

  if (parsed.type === "content") {
    emitThinkingDoneIfNeeded(postMessage, state);
    postMessage({ type: "chunk", content: parsed.content });
    onChunk?.(parsed.content);
    return "";
  }

  if (parsed.type === "thinkingDone") {
    emitThinkingDoneIfNeeded(postMessage, state);
    return "";
  }

  if (parsed.type === "final") {
    state.ended = true;
    return "";
  }

  if (!force && (trimmed.startsWith("{") || trimmed.startsWith("[") || trimmed.startsWith("data:"))) {
    return buffer;
  }

  emitStreamChunk(buffer, postMessage, false, state, format, onChunk);
  return "";
}

function emitStreamChunk(
  value: string,
  postMessage: (message: AIStreamPortMessage) => void,
  fromLine: boolean,
  state: StreamParseState,
  format: "internal" | ExternalApiFormat,
  onChunk?: (content: string) => void
): void {
  const trimmed = value.trim();
  if (fromLine && (!trimmed || trimmed.startsWith(":") || /^event:|^id:|^retry:/i.test(trimmed))) {
    return;
  }

  const parsed = parseStreamPayload(value, format);

  if (parsed.type === "content") {
    emitThinkingDoneIfNeeded(postMessage, state);
    postMessage({ type: "chunk", content: parsed.content });
    onChunk?.(parsed.content);
    return;
  }

  if (parsed.type === "thinkingDone") {
    emitThinkingDoneIfNeeded(postMessage, state);
    return;
  }

  if (parsed.type === "final") {
    state.ended = true;
    return;
  }

  const raw = fromLine && trimmed.startsWith("data:") ? trimmed.slice(5).trim() : fromLine ? `${value}\n` : value;

  if (
    fromLine &&
    ((trimmed.startsWith("data:") && (raw.startsWith("{") || raw.startsWith("[") || raw === "[DONE]")) ||
      trimmed.startsWith("{") ||
      trimmed.startsWith("["))
  ) {
    return;
  }

  // Non-JSON service leftovers are protocol noise for the current yunai API.
}

function emitThinkingDoneIfNeeded(
  postMessage: (message: AIStreamPortMessage) => void,
  state: StreamParseState
): void {
  if (state.hasThinkingDone) {
    return;
  }

  state.hasThinkingDone = true;
  postMessage({ type: "thinkingDone" });
}

function parseStreamPayload(value: string, format: "internal" | ExternalApiFormat): StreamPayloadParseResult {
  if (format !== "internal") {
    return parseExternalStreamPayload(format, value);
  }
  return parseYunaiProtocolPayload(value);
}

async function streamDemoContent(
  payload: AIStreamRequestMessage,
  signal: AbortSignal,
  postMessage: (message: AIStreamPortMessage) => void
): Promise<string> {
  const content = buildDemoContent(payload);
  const chunks = splitDemoChunks(content);
  let responseText = "";

  for (const chunk of chunks) {
    if (signal.aborted) {
      throw new DOMException("已停止生成", "AbortError");
    }
    postMessage({ type: "chunk", content: chunk });
    responseText += chunk;
    await delay(36);
  }

  return responseText;
}

function splitDemoChunks(content: string): string[] {
  const chunks: string[] = [];
  let index = 0;

  while (index < content.length) {
    const code = content.charCodeAt(index);
    const size = code % 4 === 0 ? 2 : code % 4 === 1 ? 3 : code % 4 === 2 ? 4 : 5;
    chunks.push(content.slice(index, index + size));
    index += size;
  }

  return chunks;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    globalThis.setTimeout(resolve, ms);
  });
}

function buildDemoContent(payload: AIRequestMessage): string {
  const title = getActionTitle(payload.action);
  const question = payload.userQuestion?.trim();
  const source = payload.selectedText.replace(/\s+/g, " ").trim();
  const sourcePreview = source.slice(0, 180);
  const focus = question ? `围绕“${question}”` : `按“${title}”目标`;

  return [
    `${title}结果`,
    "",
    `已${focus}整理当前内容。`,
    "",
    `内容摘要：${sourcePreview || "当前上下文中暂时没有可概括的正文。"}${source.length > sourcePreview.length ? "…" : ""}`,
    "",
    "关键信息：",
    "1. 已保留原文中的核心对象、动作和结论。",
    "2. 信息按优先级重新组织，便于快速阅读和继续处理。",
    "3. 如需更聚焦的结果，可以补充受众、篇幅或输出格式。",
    "",
    ""
  ].join("\n");
}

function getActionTitle(action: AIRequestMessage["action"]): string {
  if (action === "explain") {
    return "解释";
  }

  if (action === "summarize") {
    return "总结";
  }

  if (action === "translate") {
    return "翻译";
  }

  if (action === "expand") {
    return "扩写";
  }

  if (action === "condense") {
    return "缩写";
  }

  return "自定义处理";
}

function isAbortError(error: unknown): boolean {
  return error instanceof DOMException
    ? error.name === "AbortError"
    : error instanceof Error && error.name === "AbortError";
}

async function sendOpenAssistantMessage(mode: OpenAssistantRuntimeMessage["payload"]["mode"]): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab?.id) {
    return;
  }

  await ensureContentScript(tab.id);

  const message: OpenAssistantRuntimeMessage = {
    type: "yunai:openAssistant",
    payload: {
      source: "shortcut",
      mode
    }
  };

  await chrome.tabs.sendMessage(tab.id, message, { frameId: 0 }).catch(() => undefined);
}

async function sendAnalyzeAssistantMessage(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab?.id) {
    return;
  }

  await ensureContentScript(tab.id);
  const selection = await readActiveSelection(tab.id);

  const message: OpenAssistantRuntimeMessage = {
    type: "yunai:openAssistant",
    payload: {
      source: "shortcut",
      mode: "analysis",
      selectedText: selection.text,
      selectionReadSource: selection.source,
      selectionReadError: selection.error
    }
  };

  await chrome.tabs.sendMessage(tab.id, message, { frameId: 0 }).catch(() => undefined);
}

async function openCurrentPageAssistant(message: OpenAssistantRuntimeMessage): Promise<void> {
  assertPageAssistantPayload(message.payload);
  if (message.payload.conversationId) assertPageConversation(await readHistoryRecord(message.payload.conversationId));
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab?.id) {
    throw new Error("无法获取当前标签页。");
  }

  await ensureContentScript(tab.id);
  let nextMessage = message;
  if (message.payload.preferActiveSelection) {
    const selection = await readActiveSelection(tab.id);
    nextMessage = {
      ...message,
      payload: {
        ...message.payload,
        selectedText: selection.text || message.payload.selectedText,
        selectionReadSource: selection.source,
        selectionReadError: selection.error
      }
    };
  }
  const response = await chrome.tabs.sendMessage(tab.id, nextMessage, { frameId: 0 }) as { ok?: boolean; error?: string } | undefined;
  if (!response?.ok) throw new Error(response?.error ?? "无法打开当前页助手。");
}

async function openShortcutSettings(): Promise<void> {
  const targetUrl = "chrome://extensions/shortcuts";
  await chrome.tabs.create({ url: targetUrl });
}

async function captureScreenshotExplore(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab?.id || tab.windowId === undefined) {
    return;
  }

  await ensureContentScript(tab.id);
  await sendScreenshotStatus(tab.id, { status: "capturing" });

  try {
    await sendScreenshotStatus(tab.id, { status: "selecting" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "截图识别失败。";
    await sendScreenshotStatus(tab.id, { status: "error", error: message });
  }
}

async function captureVisibleTabForSelection(): Promise<string> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab?.id || tab.windowId === undefined) {
    throw new Error("无法获取当前标签页。");
  }

  try {
    const imageDataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
      format: "png"
    });
    capturePermissionStatus = "granted";
    return imageDataUrl;
  } catch (error) {
    capturePermissionStatus = "denied";
    const message = error instanceof Error ? error.message : String(error || "");
    lastOcrError = message || "当前页面截图失败。";
    if (/activeTab|<all_urls>|permission/i.test(message)) {
      throw new Error("当前页面不允许截图。请重新加载插件后再试；受限页面可复制文字并使用“分析”快捷键。");
    }
    throw error;
  }
}

async function ensureContentScript(tabId: number): Promise<void> {
  const existingPromise = contentScriptInjectionPromises.get(tabId);
  if (existingPromise) {
    return existingPromise;
  }

  const injectionPromise = ensureContentScriptInternal(tabId).finally(() => {
    contentScriptInjectionPromises.delete(tabId);
  });
  contentScriptInjectionPromises.set(tabId, injectionPromise);
  return injectionPromise;
}

async function ensureContentScriptInternal(tabId: number): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const pingResponse = await chrome.tabs
      .sendMessage(tabId, { type: "yunai:ping" } satisfies RuntimeMessage, { frameId: 0 })
      .catch(() => null);
    if (pingResponse) {
      return;
    }
    await delay(80);
  }

  await chrome.scripting.executeScript({
    target: { tabId, frameIds: [0] },
    files: ["assets/content.js"]
  });
  await chrome.scripting
    .executeScript({
      target: { tabId, allFrames: true },
      files: ["assets/frameBridge.js"]
    })
    .catch(() => undefined);

  await chrome.tabs
    .sendMessage(tabId, { type: "yunai:ping" } satisfies RuntimeMessage, { frameId: 0 })
    .catch((error: unknown) => {
      throw new Error(
        error instanceof Error
          ? `无法在当前页面激活 yunai：${error.message}`
          : "无法在当前页面激活 yunai。"
      );
    });
}

async function recognizeScreenshot(imageDataUrl: string): Promise<string> {
  let resolveTask: (text: string) => void = () => undefined;
  let rejectTask: (error: unknown) => void = () => undefined;
  const task = new Promise<string>((resolve, reject) => {
    resolveTask = resolve;
    rejectTask = reject;
  });
  ocrRecognitionQueue = ocrRecognitionQueue
    .catch(() => undefined)
    .then(async () => {
      try {
        resolveTask(await recognizeScreenshotInternal(imageDataUrl));
      } catch (error) {
        rejectTask(error);
      }
    });
  return task;
}

async function recognizeScreenshotInternal(imageDataUrl: string): Promise<string> {
  if (getOcrRuntimeMode() === "legacyTab") {
    return recognizeScreenshotInLegacyTab(imageDataUrl);
  }

  await ensureOffscreenDocument();
  const message: OcrImageRuntimeMessage = {
    type: "yunai:ocrImage",
    payload: { imageDataUrl }
  };
  const response = await sendOcrRuntimeMessage(message);

  if (!response.ok) {
    throw new Error(response.error ?? "OCR 识别失败。");
  }

  scheduleOffscreenClose();
  return response.text ?? "";
}

function getOcrRuntimeMode(): OcrRuntimeMode {
  return hasOffscreenApi() ? "offscreen" : "legacyTab";
}

function hasOffscreenApi(): boolean {
  const chromeWithOptionalOffscreen = chrome as typeof chrome & {
    offscreen?: {
      createDocument?: unknown;
    };
  };
  return typeof chromeWithOptionalOffscreen.offscreen?.createDocument === "function";
}

async function recognizeScreenshotInLegacyTab(imageDataUrl: string): Promise<string> {
  const tab = await chrome.tabs.create({
    active: false,
    url: chrome.runtime.getURL("offscreen.html")
  });
  if (!tab.id) {
    throw new Error("无法创建旧版浏览器 OCR 运行页。");
  }

  try {
    await waitForTabComplete(tab.id);
    const message: OcrImageRuntimeMessage = {
      type: "yunai:ocrImage",
      payload: { imageDataUrl }
    };
    const response = await sendOcrRuntimeMessage(message, 4);
    if (!response.ok) {
      throw new Error(response.error ?? "OCR 识别失败。");
    }
    return response.text ?? "";
  } finally {
    await chrome.tabs.remove(tab.id).catch(() => undefined);
  }
}

async function sendOcrRuntimeMessage(
  message: OcrImageRuntimeMessage,
  attempts = 2
): Promise<{ ok: boolean; text?: string; error?: string }> {
  let lastError = "";
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const response = await chrome.runtime
      .sendMessage(message)
      .catch((error: unknown) => {
        lastError = error instanceof Error ? error.message : "OCR 页面尚未就绪。";
        return null;
      }) as { ok: boolean; text?: string; error?: string } | null;
    if (response) {
      return response;
    }
    await delay(150);
  }
  throw new Error(lastError || "OCR 页面尚未就绪。");
}

async function waitForTabComplete(tabId: number): Promise<void> {
  const current = await chrome.tabs.get(tabId);
  if (current.status === "complete") {
    await delay(80);
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      reject(new Error("旧版浏览器 OCR 运行页加载超时。"));
    }, 10000);
    const listener = (updatedTabId: number, changeInfo: chrome.tabs.TabChangeInfo) => {
      if (updatedTabId !== tabId || changeInfo.status !== "complete") {
        return;
      }
      clearTimeout(timeoutId);
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    };
    chrome.tabs.onUpdated.addListener(listener);
  });
  await delay(80);
}

async function ensureOffscreenDocument(): Promise<void> {
  offscreenCreationPromise ??= createOffscreenDocumentIfNeeded().finally(() => {
    offscreenCreationPromise = null;
  });
  return offscreenCreationPromise;
}

async function createOffscreenDocumentIfNeeded(): Promise<void> {
  const offscreenUrl = chrome.runtime.getURL("offscreen.html");

  if (!hasOffscreenApi()) {
    throw new Error("当前浏览器不支持离屏 OCR。");
  }

  const runtimeWithContexts = chrome.runtime as typeof chrome.runtime & {
    getContexts?: typeof chrome.runtime.getContexts;
  };
  const existingContexts = runtimeWithContexts.getContexts
    ? await runtimeWithContexts.getContexts({
        contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
        documentUrls: [offscreenUrl]
      })
    : [];

  if (existingContexts.length > 0) {
    return;
  }

  await chrome.offscreen
    .createDocument({
      url: "offscreen.html",
      reasons: [chrome.offscreen.Reason.WORKERS, chrome.offscreen.Reason.CLIPBOARD],
      justification: "使用本地 OCR worker 并在用户主动操作时读取云文档选区"
    })
    .catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error || "");
      if (!/single offscreen|already exists/i.test(message)) {
        throw error;
      }
    });
}

function scheduleOffscreenClose(): void {
  void chrome.alarms.create(OFFSCREEN_CLOSE_ALARM, { delayInMinutes: 5 });
}

async function sendScreenshotStatus(
  tabId: number,
  payload: Extract<RuntimeMessage, { type: "yunai:screenshotOcrStatus" }>["payload"]
): Promise<void> {
  await chrome.tabs
    .sendMessage(tabId, {
      type: "yunai:screenshotOcrStatus",
      payload
    } satisfies RuntimeMessage, { frameId: 0 })
    .catch(() => undefined);
}

async function collectTabFrameTexts(tabId: number): Promise<string[]> {
  const frames = (await chrome.webNavigation.getAllFrames({ tabId }).catch(() => [])) ?? [];
  const responses = await Promise.all(
    frames.map((frame) =>
      chrome.tabs
        .sendMessage(tabId, { type: "yunai:collectFrameText" } satisfies RuntimeMessage, { frameId: frame.frameId })
        .then((response: { text?: string } | undefined) => response?.text ?? "")
        .catch(() => "")
    )
  );
  return responses.filter(Boolean);
}

async function readActiveTabSelection(): Promise<{
  text: string;
  source?: SelectionReadSource;
  error?: string;
}> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    throw new Error("无法获取当前标签页。");
  }
  await ensureContentScript(tab.id);
  return readActiveSelection(tab.id);
}

async function readActiveSelection(
  tabId: number
): Promise<{ text: string; source?: SelectionReadSource; error?: string }> {
  const frameIds = await getTabFrameIds(tabId);
  const direct = await readSelectionFromFrames(tabId, frameIds);

  if (direct?.text?.trim()) {
    return { text: direct.text.trim(), source: direct.source ?? "selectionApi" };
  }

  let clipboardText = "";
  try {
    const clipboardResult = await readClipboardText();
    clipboardText = (clipboardResult.text ?? "").trim();
  } catch {
    // Fallback below returns user-facing guidance when clipboard cannot be read.
  }

  if (clipboardText) {
    return { text: clipboardText, source: "clipboardRead" };
  }

  return { text: "", error: "当前页面无法自动获取文字，请粘贴文字或使用OCR识别。" };
}

async function getTabFrameIds(tabId: number): Promise<number[]> {
  const frames = (await chrome.webNavigation.getAllFrames({ tabId }).catch(() => [])) ?? [];
  return Array.from(new Set([0, ...frames.map((frame) => frame.frameId)])).filter((frameId) => frameId >= 0);
}

async function readSelectionFromFrames(
  tabId: number,
  frameIds: number[]
): Promise<{ text: string; source?: SelectionReadSource } | null> {
  for (const frameId of frameIds) {
    const response = (await chrome.tabs
      .sendMessage(
        tabId,
        { type: "yunai:readSelectionFromPage" } satisfies RuntimeMessage,
        { frameId }
      )
      .catch(() => null)) as { text?: string; source?: SelectionReadSource } | null;

    if (response?.text?.trim()) {
      return { text: response.text.trim(), source: response.source ?? "selectionApi" };
    }
  }

  return null;
}

async function readClipboardText(): Promise<ClipboardReadResult> {
  await ensureOffscreenDocument();
  const response = (await chrome.runtime.sendMessage({
    type: "yunai:clipboard",
    payload: { action: "read" }
  } satisfies ClipboardRuntimeMessage)) as ClipboardReadResult;
  scheduleOffscreenClose();
  if (!response.ok) {
    throw new Error(response.error ?? "读取剪贴板失败。");
  }
  return response;
}

async function runDiagnostics(): Promise<DiagnosticReport> {
  const [settings, storageBytes, commands, indexedResults, clipboardPermissionGranted, capturePermissionGranted] = await Promise.all([
    getSettings(),
    chrome.storage.local.getBytesInUse(null),
    chrome.commands.getAll(),
    readLocalIndex().catch(() => []),
    chrome.permissions.contains({ permissions: ["clipboardRead", "clipboardWrite"] }).catch(() => false),
    chrome.permissions.contains({ origins: ["<all_urls>"] }).catch(() => false)
  ]);
  const browserVersion = getChromeVersion();
  const ocrRuntimeMode = getOcrRuntimeMode();
  return {
    generatedAt: new Date().toISOString(),
    items: [
      {
        key: "version",
        label: "插件版本",
        value: chrome.runtime.getManifest().version,
        description: "当前加载的芋艿扩展版本，用于确认代码和文档是否匹配。",
        status: "info"
      },
      ...buildIntranetDiagnostics({
        serviceMode: settings.serviceMode,
        serviceUrl: sanitizeServiceUrlForLogs(getSelectedServiceEndpoint(settings)),
        hasApiKey: settings.serviceMode === "dsh" ? !!settings.dshService.token.trim()
          : !!settings.externalService.profiles[settings.externalService.format].apiKey.trim(),
        excludedDomainCount: settings.excludedDomains.length
      }),
      {
        key: "demoMode",
        label: "离线示例",
        value: settings.demoMode ? "开启" : "关闭",
        description: "开启时不连接外部模型服务，使用本地示例内容完成交互。",
        status: settings.demoMode ? "warning" : "success"
      },
      {
        key: "browserVersion",
        label: "浏览器版本",
        value: browserVersion || "无法识别",
        description: "Chrome 109 及以上使用 Offscreen OCR；Chrome 101–108 使用临时扩展页兼容通道。",
        status: browserVersion ? "info" : "warning"
      },
      {
        key: "ocrRuntimeMode",
        label: "OCR 运行模式",
        value: ocrRuntimeMode === "offscreen" ? "Offscreen 本地 OCR" : "旧版临时页本地 OCR",
        description: "根据当前浏览器能力自动选择，识别过程始终使用扩展内本地资源。",
        status: "success"
      },
      {
        key: "capturePermissionStatus",
        label: "截图权限状态",
        value: capturePermissionGranted ? capturePermissionStatus : "缺少 <all_urls> 权限",
        description: "截图 OCR 需要 <all_urls> 或由用户手势临时授予 activeTab；受限浏览器页面仍不可截图。",
        status: capturePermissionGranted && capturePermissionStatus !== "denied" ? "success" : "error"
      },
      {
        key: "lastOcrError",
        label: "最近 OCR 错误",
        value: lastOcrError || "无",
        description: "记录本次浏览器会话最近一次 OCR 失败原因，成功识别后自动清空。",
        status: lastOcrError ? "error" : "success"
      },
      {
        key: "clipboardPermission",
        label: "剪贴板兜底能力",
        value: clipboardPermissionGranted ? "权限可用" : "权限不可用",
        description: "用于用户主动激活插件时读取当前剪贴板文本，作为云文档无法暴露选区时的文本来源。",
        status: clipboardPermissionGranted ? "success" : "error"
      },
      {
        key: "storageBytes",
        label: "本地存储占用",
        value: `${Math.round(storageBytes / 1024)} KB`,
        description: "包含设置、最近日志和旧版索引元数据；正文索引主体存储于 IndexedDB。",
        status: storageBytes > 4 * 1024 * 1024 ? "warning" : "success"
      },
      {
        key: "indexCount",
        label: "本地索引数量",
        value: indexedResults.length,
        description: "当前 IndexedDB 中可被 popup 搜索的本地文件索引条数。",
        status: indexedResults.length ? "success" : "info"
      },
      {
        key: "commands",
        label: "快捷键",
        value: commands.map((command) => `${command.description || command.name}: ${command.shortcut || "未设置"}`).join("；"),
        description: "Chrome 扩展快捷键配置，若为空可前往 chrome://extensions/shortcuts 设置。",
        status: commands.some((command) => command.shortcut) ? "success" : "warning"
      }
    ]
  };
}

function getChromeVersion(): string {
  return navigator.userAgent.match(/(?:Chrome|Chromium)\/([\d.]+)/)?.[1] ?? "";
}

async function searchNavigation(
  query: string,
  scope?: "history" | "bookmarks" | "local"
): Promise<NavigationSearchResult[]> {
  const normalizedQuery = query.trim();

  if (!normalizedQuery) {
    return [];
  }

  const [historyResults, bookmarkResults, localFolderResults] = await Promise.all([
    scope && scope !== "history" ? Promise.resolve([]) : searchHistory(normalizedQuery),
    scope && scope !== "bookmarks" ? Promise.resolve([]) : searchBookmarks(normalizedQuery),
    scope && scope !== "local" ? Promise.resolve([]) : searchLocalFolder(normalizedQuery)
  ]);
  const localFileResults = localFolderResults.filter((result) => result.source === "localFile");
  const urlFolderResults = localFolderResults.filter((result) => result.source === "urlFolder");

  return [...localFileResults, ...bookmarkResults, ...urlFolderResults, ...historyResults]
    .sort((first, second) => scoreSearchResult(second, normalizedQuery) - scoreSearchResult(first, normalizedQuery))
    .slice(0, 24);
}

async function searchHistory(query: string): Promise<NavigationSearchResult[]> {
  const items = await chrome.history.search({
    text: query,
    maxResults: 8,
    startTime: 0
  });

  return items
    .filter((item) => Boolean(item.url) && isOpenableUrl(item.url ?? ""))
    .map((item) => ({
      id: `history:${item.id}`,
      source: "history" as const,
      title: item.title?.trim() || item.url || "历史记录",
      url: item.url ?? "",
      subtitle: item.url,
      lastVisitTime: item.lastVisitTime
    }));
}

async function searchBookmarks(query: string): Promise<NavigationSearchResult[]> {
  const [nodes, pathMap] = await Promise.all([chrome.bookmarks.search(query), getBookmarkPathMap()]);

  return nodes
    .filter((node) => Boolean(node.url) && isOpenableUrl(node.url ?? ""))
    .slice(0, 8)
    .map((node) => {
      const bookmarkPath = pathMap.get(node.id) ?? "";
      return {
        id: `bookmark:${node.id}`,
        source: "bookmark" as const,
        title: node.title?.trim() || node.url || "书签",
        url: node.url ?? "",
        subtitle: bookmarkPath || node.url,
        bookmarkPath
      };
    });
}

async function getBookmarkPathMap(): Promise<Map<string, string>> {
  if (bookmarkPathCache) {
    return bookmarkPathCache;
  }
  const roots = await chrome.bookmarks.getTree();
  const map = new Map<string, string>();

  const visit = (node: chrome.bookmarks.BookmarkTreeNode, path: string[]): void => {
    const nextPath = node.title ? [...path, node.title] : path;

    if (node.url) {
      map.set(node.id, path.join(" / "));
      return;
    }

    node.children?.forEach((child) => visit(child, nextPath));
  };

  roots.forEach((root) => visit(root, []));
  bookmarkPathCache = map;
  return map;
}

function scoreSearchResult(result: NavigationSearchResult, query: string): number {
  const title = result.title.toLowerCase();
  const normalizedQuery = query.toLowerCase();
  let score = title === normalizedQuery ? 100 : title.startsWith(normalizedQuery) ? 70 : title.includes(normalizedQuery) ? 50 : 0;
  if (result.bookmarkPath?.toLowerCase().includes(normalizedQuery)) score += 20;
  if (result.relativePath?.toLowerCase().includes(normalizedQuery)) score += 18;
  if (result.excerpt?.toLowerCase().includes(normalizedQuery)) score += 10;
  if (result.lastVisitTime) score += Math.min(10, result.lastVisitTime / Date.now() * 10);
  return score;
}

async function searchLocalFolder(query: string): Promise<NavigationSearchResult[]> {
  const normalizedQuery = query.trim().toLowerCase();
  const cache = await getLocalSearchCache();
  const results: NavigationSearchResult[] = [];

  for (const item of cache) {
    if (item.haystack.includes(normalizedQuery)) {
      results.push(item.result);
      if (results.length >= 8) {
        break;
      }
    }
  }

  return results;
}

function getLocalSearchCache(): Promise<Array<{ result: NavigationSearchResult; haystack: string }>> {
  if (localSearchCache) {
    touchLocalSearchCache();
    return Promise.resolve(localSearchCache);
  }
  localSearchCachePromise ??= loadLocalSearchCache().finally(() => {
    localSearchCachePromise = null;
  });
  return localSearchCachePromise;
}

async function loadLocalSearchCache(): Promise<Array<{ result: NavigationSearchResult; haystack: string }>> {
  const indexedResults = await readLocalIndex().catch(() => []);
  if (indexedResults.length) {
    localSearchCache = buildLocalSearchCache(indexedResults);
    touchLocalSearchCache();
    return localSearchCache;
  }

  const stored = await chrome.storage.local.get([YUNAI_LOCAL_FOLDER_RESULTS_KEY, YUNAI_URL_FOLDER_RESULTS_KEY]);
  const results =
    (stored[YUNAI_LOCAL_FOLDER_RESULTS_KEY] as NavigationSearchResult[] | undefined) ??
    (stored[YUNAI_URL_FOLDER_RESULTS_KEY] as NavigationSearchResult[] | undefined) ??
    [];
  localSearchCache = buildLocalSearchCache(results);
  touchLocalSearchCache();
  return localSearchCache;
}

function buildLocalSearchCache(
  results: NavigationSearchResult[]
): Array<{ result: NavigationSearchResult; haystack: string }> {
  return results.map((result) => ({
    result,
    haystack: [
      result.title,
      result.url,
      result.subtitle,
      result.bookmarkPath,
      result.relativePath,
      result.extension,
      result.excerpt
    ]
      .filter(Boolean)
      .join("\n")
      .toLowerCase()
  }));
}

async function openSearchResult(
  url: string,
  source: NavigationSearchResult["source"]
): Promise<void> {
  if (source === "localFile") {
    if (!url) {
      throw new Error("请先在设置页填写本地根路径并重新索引。");
    }

    if (!isOpenableFileUrl(url)) {
      throw new Error("本地目录地址无效，请检查本地根路径。");
    }

    try {
      await chrome.tabs.create({ url });
      return;
    } catch {
      throw new Error("本地目录打开失败，请确认 Chrome 已允许扩展访问文件 URL。");
    }
  }

  if (!isOpenableUrl(url)) {
    throw new Error("只能打开 http/https 网页地址。");
  }

  await chrome.tabs.create({ url });
}

export {};
