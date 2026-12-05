import type { DshBrowserRuntimeMessage, DshReadPageRuntimeMessage } from "./dshBrowser";
import type { OnboardingState } from "./intranet/onboarding";
import type { SiteActionPreference } from "./intranet/siteActionPrefs";

export type SelectionAction = "explain" | "summarize" | "translate" | "expand" | "condense" | "custom";
export type AIServiceMode = "internal" | "external" | "dsh";
export type ExternalApiFormat = "openai" | "anthropic" | "gemini";

export type WindowMode = "floating" | "side";
export type OcrRuntimeMode = "offscreen" | "legacyTab";
export type SelectionReadSource = "selectionApi" | "frameBridge" | "clipboardRead";
export type ClipboardReadMethod =
  | "clipboard.read:text/plain"
  | "clipboard.read:text/html"
  | "clipboard.read:text"
  | "clipboard.readText"
  | "execCommand:paste"
  | "none";

export interface FloatingIconPosition {
  side: "left" | "right";
  y: number;
}

export interface DebugLogConfig {
  enabled: boolean;
  includeRequestBody: boolean;
  includeResponseText: boolean;
}

export interface InternalAIServiceConfig {
  serviceUrl: string;
  prompts: Record<SelectionAction, string>;
}

export interface ExternalApiProfile {
  endpoint: string;
  apiKey: string;
  model: string;
}

export interface ExternalAIServiceConfig {
  format: ExternalApiFormat;
  profiles: Record<ExternalApiFormat, ExternalApiProfile>;
  prompts: Record<SelectionAction, string>;
}

export interface DshServiceConfig {
  /** DSH 插件网关基地址，例如 http://127.0.0.1:3080/yunai */
  endpoint: string;
  /** 插件配置的 Bearer Token */
  token: string;
  /** 新建 DSH 会话的默认工作目录；留空使用插件配置 */
  cwd: string;
  /** 新对话/切换对话时归档上一个 DSH 会话，避免 DSH 侧堆积 */
  archivePrevious: boolean;
  browserReadEnabled: boolean;
}

export interface DshToolEvent {
  callId?: string;
  name?: string;
  args?: string;
  status: "call" | "result";
  result?: string;
}

export interface DshQuestionOption {
  label: string;
  description?: string;
  [key: string]: unknown;
}

export interface DshQuestionInput {
  /** text | textarea | password | number | email | url 等原生输入类型。 */
  type?: string;
  placeholder?: string;
  value?: string;
  defaultValue?: string;
  multiline?: boolean;
  maxLength?: number;
  [key: string]: unknown;
}

export interface DshQuestionIntent {
  kind: string;
  approve?: string;
  reject?: string;
  always?: string;
  callId?: string;
  subject?: { name?: string; icon?: string; [key: string]: unknown };
  display?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface DshQuestion {
  id: string;
  question: string;
  header?: string;
  detail?: string;
  multiSelect?: boolean;
  options?: DshQuestionOption[];
  input?: DshQuestionInput;
  intent?: DshQuestionIntent;
  [key: string]: unknown;
}

export type DshInteractionKind = "question" | "approval" | (string & {});

/**
 * DSH 交互批次。网关 v2 会原样透传 payload；旧版网关只发 questions 字段。
 * 所有未知字段都保留，渲染层按能识别的字段降级，不因新交互形态中断会话。
 */
export interface DshInteractionBatch {
  protocol?: string;
  kind?: DshInteractionKind;
  sessionId?: string;
  callId: string;
  timed?: boolean;
  questions: DshQuestion[];
  toolName?: string;
  reason?: string;
  displayReason?: string;
  payload?: Record<string, unknown>;
  [key: string]: unknown;
}

/** @deprecated 使用 DshInteractionBatch；保留别名兼容历史代码。 */
export type DshQuestionBatch = DshInteractionBatch;

export interface DshAnswer {
  id: string;
  selected: string[];
  custom?: string;
}

export interface DshQuestionState extends DshInteractionBatch {
  submitted?: boolean;
  answers?: DshAnswer[];
  decision?: string;
}

export type ThemeStyle = "antigravity" | "codex" | "claude";

export type ThemeMode = "system" | "dark" | "light";

export interface AppearanceConfig {
  style: ThemeStyle;
  mode: ThemeMode;
}

export interface YunaiSettings {
  appearance: AppearanceConfig;
  onboarding: OnboardingState;
  siteActionPreferences: SiteActionPreference[];
  serviceMode: AIServiceMode;
  internalService: InternalAIServiceConfig;
  externalService: ExternalAIServiceConfig;
  dshService: DshServiceConfig;
  localRootPath: string;
  excludedDomains: string[];
  showSelectionButton: boolean;
  floatingButtonEnabled: boolean;
  windowMode: WindowMode;
  demoMode: boolean;
  floatingIconPosition: FloatingIconPosition;
  debugLog: DebugLogConfig;
}

export interface AIRequestMessage {
  action: SelectionAction;
  selectedText: string;
  userQuestion?: string;
  demoMode?: boolean;
  image?: AssistantContextImage;
  /** DSH 模式下的会话 ID；用于连续追问 */
  dshSessionId?: string;
  promptContext?: {
    title?: string;
    domain?: string;
    source?: string;
  };
}

export interface AIResponseMessage {
  ok: boolean;
  content?: string;
  error?: string;
}

export type AIStreamRequestMessage = AIRequestMessage;

export type AIStreamPortMessage =
  | { type: "heartbeat" }
  | {
      type: "start";
      executionLabel?: string;
    }
  | {
      type: "status";
      status: string;
    }
  | {
      type: "chunk";
      content: string;
    }
  | {
      type: "replace";
      content: string;
    }
  | {
      type: "thinkingDone";
    }
  | {
      type: "done";
    }
  | {
      type: "stopped";
      reason?: string;
    }
  | {
      type: "session";
      sessionId: string;
    }
  | {
      type: "tool";
      tool: DshToolEvent;
    }
  | {
      type: "question";
      batch: DshQuestionBatch;
    }
  | {
      type: "interaction";
      batch: DshInteractionBatch;
    }
  | {
      type: "approval";
      batch: DshInteractionBatch;
    }
  | {
      type: "questionDone";
      callId: string;
    }
  | {
      type: "error";
      error: string;
    };

export interface DebugLogEntry {
  dshFinal?: boolean;
  id: string;
  createdAt: number;
  type: "request";
  status: "start" | "success" | "error" | "stopped";
  action?: SelectionAction;
  serviceUrl?: string;
  requestBody?: unknown;
  responseText?: string;
  statusCode?: number;
  error?: string;
  durationMs?: number;
}

export interface DiagnosticItem {
  key: string;
  label: string;
  value: unknown;
  description: string;
  status?: "success" | "warning" | "error" | "info";
}

export interface DiagnosticReport {
  generatedAt: string;
  items: DiagnosticItem[];
}

export interface RunActionRuntimeMessage {
  type: "yunai:runAction";
  payload: AIRequestMessage;
}

export interface OpenOptionsRuntimeMessage {
  type: "yunai:openOptions";
}

export interface OpenShortcutSettingsRuntimeMessage {
  type: "yunai:openShortcutSettings";
}

export interface PingRuntimeMessage {
  type: "yunai:ping";
}

export interface OpenAssistantRuntimeMessage {
  type: "yunai:openAssistant";
  payload: {
    source: "shortcut" | "toolbar" | "content";
    mode: "explore" | "chat" | "analysis";
    selectedText?: string;
    autoRunAction?: SelectionAction;
    initialQuestion?: string;
    autoSubmit?: boolean;
    preferActiveSelection?: boolean;
    includePageContext?: boolean;
    selectionReadSource?: SelectionReadSource;
    selectionReadError?: string;
    contextFiles?: AssistantContextFile[];
    image?: AssistantContextImage;
    conversationId?: string;
  };
}

export interface SaveConversationRuntimeMessage {
  type: "yunai:saveConversation";
  payload: {
    record: import("./conversationHistory").ConversationRecord;
    expectedRevision: number;
  };
}

export interface GetConversationRuntimeMessage {
  type: "yunai:getConversation";
  payload: { id: string };
}

export interface SearchConversationsRuntimeMessage {
  type: "yunai:searchConversations";
  payload: import("./conversationHistory").ConversationSearchQuery;
}

export interface UpdateConversationMetaRuntimeMessage {
  type: "yunai:updateConversationMeta";
  payload: { id: string; change: import("./conversationHistory").ConversationMetaChange };
}

export interface AssistantContextFile {
  id: string;
  name: string;
  extension?: string;
  content: string;
  sourceUrl?: string;
  captureLimited?: boolean;
}

export interface AssistantContextImage {
  name: string;
  dataUrl: string;
  recipient: string;
}

export type MaterialContextRuntimeMessage =
  | { type: "yunai:listContextTabs" }
  | { type: "yunai:collectContextTab"; payload: { tabId: number; url: string } };

export interface CaptureScreenshotExploreRuntimeMessage {
  type: "yunai:captureScreenshotExplore";
  payload?: {
    selectionRect?: {
      left: number;
      top: number;
      width: number;
      height: number;
    };
  };
}

export interface ScreenshotOcrStatusRuntimeMessage {
  type: "yunai:screenshotOcrStatus";
  payload:
    | {
        status: "capturing";
      }
    | {
        status: "selecting";
      }
    | {
        status: "recognizing";
      }
    | {
        status: "error";
        error: string;
      };
}

export interface OcrScreenshotSelectionRuntimeMessage {
  type: "yunai:ocrScreenshotSelection";
  payload: {
    imageDataUrl: string;
  };
}

export interface OcrImageRuntimeMessage {
  type: "yunai:ocrImage";
  payload: {
    imageDataUrl: string;
  };
}

export interface CollectFrameTextRuntimeMessage {
  type: "yunai:collectFrameText";
}

export interface CollectTabFrameTextsRuntimeMessage {
  type: "yunai:collectTabFrameTexts";
}

export interface ReadActiveSelectionRuntimeMessage {
  type: "yunai:readActiveSelection";
}

export interface ReadSelectionFromPageRuntimeMessage {
  type: "yunai:readSelectionFromPage";
}

export interface ClipboardRuntimeMessage {
  type: "yunai:clipboard";
  payload:
    | {
        action: "read";
      }
    | {
        action: "write";
        text: string;
      };
}

export interface ClipboardReadResult {
  ok: boolean;
  text?: string;
  method?: ClipboardReadMethod;
  types?: string[];
  errorName?: string;
  error?: string;
}

export interface FrameSelectionChangedRuntimeMessage {
  type: "yunai:frameSelectionChanged";
  payload: {
    text: string;
    rect?: {
      left: number;
      top: number;
      width: number;
      height: number;
    };
  };
}

export interface GetDebugLogsRuntimeMessage {
  type: "yunai:getDebugLogs";
  payload?: {
    page?: number;
    pageSize?: number;
  };
}

export interface ClearDebugLogsRuntimeMessage {
  type: "yunai:clearDebugLogs";
}

export interface ClearLocalIndexRuntimeMessage {
  type: "yunai:clearLocalIndex";
}

export interface RunDiagnosticsRuntimeMessage {
  type: "yunai:runDiagnostics";
}

export interface ExecuteBuiltInSkillRuntimeMessage {
  type: "yunai:executeBuiltInSkill";
  payload: {
    skillId: string;
    operation: "run" | "start" | "stop" | "status";
    intervalMinutes?: number;
    tabId?: number;
    windowId?: number;
  };
}

export type NavigationSearchSource = "history" | "bookmark" | "urlFolder" | "localFile";

export interface NavigationSearchResult {
  id: string;
  source: NavigationSearchSource;
  title: string;
  url: string;
  subtitle?: string;
  lastVisitTime?: number;
  bookmarkPath?: string;
  relativePath?: string;
  directoryUrl?: string;
  extension?: string;
  excerpt?: string;
}

export interface SearchNavigationRuntimeMessage {
  type: "yunai:searchNavigation";
  payload: {
    query: string;
    scope?: "history" | "bookmarks" | "local";
  };
}

export interface OpenSearchResultRuntimeMessage {
  type: "yunai:openSearchResult";
  payload: {
    url: string;
    source: NavigationSearchSource;
    title?: string;
  };
}

export interface IndexUrlFolderRuntimeMessage {
  type: "yunai:indexUrlFolder";
  payload: {
    folderName: string;
    results: NavigationSearchResult[];
    urlShortcutCount?: number;
    documentCount?: number;
    extensions?: string[];
  };
}

export interface DshArchiveRuntimeMessage {
  type: "yunai:dshArchive";
  payload: {
    sessionId: string;
    archived: boolean;
  };
}

export interface DshAnswerRuntimeMessage {
  type: "yunai:dshAnswer";
  payload: {
    sessionId: string;
    callId: string;
    answers: DshAnswer[];
  };
}

export interface DshApprovalRuntimeMessage {
  type: "yunai:dshApproval";
  payload: {
    sessionId: string;
    callId: string;
    decision: "allowed-once" | "rejected";
  };
}

export interface ConfigBackupStatusRuntimeMessage {
  type: "yunai:configBackup:status";
}

export interface ConfigBackupExportRuntimeMessage {
  type: "yunai:configBackup:export";
  payload: {
    includeSecrets: boolean;
    includeConversations: boolean;
  };
}

export interface ConfigBackupImportRuntimeMessage {
  type: "yunai:configBackup:import";
  payload: {
    snapshot: unknown;
    mode: "merge" | "replace";
  };
}

export interface ConfigBackupSaveRuntimeMessage {
  type: "yunai:configBackup:save";
}

export interface ConfigBackupRestoreRuntimeMessage {
  type: "yunai:configBackup:restore";
}

export interface ConfigBackupPrefsRuntimeMessage {
  type: "yunai:configBackup:prefs";
  payload?: {
    autoBackup?: boolean;
  };
}

export interface UpdateFloatingPositionRuntimeMessage {
  type: "yunai:updateFloatingPosition";
  payload: {
    side: "left" | "right";
    y: number;
  };
}

export interface SaveRecentTaskRuntimeMessage {
  type: "yunai:saveRecentTask";
  payload: {
    action: SelectionAction;
    title: string;
    sourceText: string;
  };
}

type DesktopRuntimeMessage =
  | { type: "yunai:desktopBridge"; payload: { operation: string; data?: unknown } }
  | { type: "yunai:migrateDesktop" };

export type RuntimeMessage =
  | DesktopRuntimeMessage
  | MaterialContextRuntimeMessage
  | RunActionRuntimeMessage
  | SaveConversationRuntimeMessage
  | GetConversationRuntimeMessage
  | SearchConversationsRuntimeMessage
  | UpdateConversationMetaRuntimeMessage
  | OpenOptionsRuntimeMessage
  | OpenShortcutSettingsRuntimeMessage
  | PingRuntimeMessage
  | OpenAssistantRuntimeMessage
  | CaptureScreenshotExploreRuntimeMessage
  | ScreenshotOcrStatusRuntimeMessage
  | OcrScreenshotSelectionRuntimeMessage
  | OcrImageRuntimeMessage
  | CollectFrameTextRuntimeMessage
  | CollectTabFrameTextsRuntimeMessage
  | ReadActiveSelectionRuntimeMessage
  | ReadSelectionFromPageRuntimeMessage
  | ClipboardRuntimeMessage
  | FrameSelectionChangedRuntimeMessage
  | GetDebugLogsRuntimeMessage
  | ClearDebugLogsRuntimeMessage
  | ClearLocalIndexRuntimeMessage
  | RunDiagnosticsRuntimeMessage
  | ExecuteBuiltInSkillRuntimeMessage
  | SearchNavigationRuntimeMessage
  | OpenSearchResultRuntimeMessage
  | IndexUrlFolderRuntimeMessage
  | UpdateFloatingPositionRuntimeMessage
  | SaveRecentTaskRuntimeMessage
  | DshArchiveRuntimeMessage
  | DshAnswerRuntimeMessage
  | DshApprovalRuntimeMessage
  | DshBrowserRuntimeMessage
  | DshReadPageRuntimeMessage
  | ConfigBackupStatusRuntimeMessage
  | ConfigBackupExportRuntimeMessage
  | ConfigBackupImportRuntimeMessage
  | ConfigBackupSaveRuntimeMessage
  | ConfigBackupRestoreRuntimeMessage
  | ConfigBackupPrefsRuntimeMessage;
