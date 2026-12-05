import uiStyles from "../shared/ui.css?inline";
import markdownStyles from "../shared/markdown.css?inline";
import processStyles from "../shared/process.css?inline";
import panelStyles from "./panel.css?inline";
import { assertPageAssistantPayload, assertPageConversation } from "../shared/conversationAccess";
import { renderMarkdown, updateMarkdown } from "../shared/markdown";
import { contentLayoutStyles } from "./layout";
import { collectReadablePageText, normalizeCollectedPageTexts } from "../shared/pageText";
import { resolveConversationStart } from "../shared/conversationStart";
import { DEFAULT_SETTINGS, YUNAI_SETTINGS_KEY, isDomainExcluded, mergeSettings } from "../shared/settings";
import { applyThemeToElement, installShadowHostTheme, THEME_MODE_OPTIONS, THEME_STYLE_OPTIONS, updateAppearanceInStorage } from "../shared/theme";
import type { ThemeMode, ThemeStyle } from "../shared/types";
import { getSelectedServiceLabel } from "../shared/aiService";
import { listBuiltInSkills, resolveBuiltInSkillCommand } from "../shared/skills";
import type { BuiltInSkillDefinition, ResolvedSkillCommand, SkillExecutionResponse } from "../shared/skills";
import { YUNAI_USER_SKILLS_KEY, loadStoredUserSkills } from "../shared/userSkills";
import type { StoredUserSkill } from "../shared/userSkills";
import { filterSkillMentions, getSkillMentionRange, insertSkillMention } from "../shared/skillMention";
import { buildAssistantFileContext, describeAssistantContext, resolveAssistantSourcePresentation } from "../shared/assistantContext";
import { normalizeSelection } from "../shared/intranet/selectionNormalize";
import { resolveSitePreference } from "../shared/intranet/siteActionPrefs";
import { appendStreamFailure, takeUnicodePrefix } from "../shared/streamRender";
import { mergeToolEvent } from "../shared/dshProcess";
import { mergeDshInteractionBatch } from "../shared/dshInteraction";
import { renderDshProcess } from "./dshProcessView";
import { renderDshInteractionCards } from "./dshInteractionView";
import { deriveConversationTitle, messageTimestamp } from "../shared/conversationHistory";
import type { ConversationRecord, HistoryMessage, SaveConversationResult } from "../shared/conversationHistory";
import type {
  AIStreamPortMessage,
  AIStreamRequestMessage,
  AssistantContextFile,
  DshQuestionState,
  RuntimeMessage,
  SelectionAction,
  SelectionReadSource,
  YunaiSettings
} from "../shared/types";

interface YunaiContentWindow extends Window {
  __yunaiContentLoaded__?: boolean;
}

const contentWindow = window as YunaiContentWindow;
const shouldInitializeContent = !contentWindow.__yunaiContentLoaded__;
if (shouldInitializeContent) {
  contentWindow.__yunaiContentLoaded__ = true;
  document.querySelectorAll("#yunai-extension-root").forEach((element) => element.remove());
}

if (shouldInitializeContent) {
type TriggerSource = "selection" | "floatingButton" | "pageAction" | "followUp" | "shortcut" | "toolbar";
type AssistantView = "selectionActions" | "quickHome" | "result";
type ConversationRole = "assistant" | "user";
type MessageRating = "like" | "dislike";

interface ConversationMessage extends HistoryMessage {
  role: ConversationRole;
  triggerSource: TriggerSource;
  rating?: MessageRating;
}

interface HistorySession {
  id: string;
  createdAt: number;
  revision: number;
  title: string;
  queue: Promise<void>;
}

interface CopyTextResult {
  ok: boolean;
  method: "clipboard" | "execCommand" | "none";
  errorMessage?: string;
}

interface FrameSelectionMessage {
  text: string;
  rect?: {
    left: number;
    top: number;
    width: number;
    height: number;
  };
}

const SELECTION_ACTIONS: Array<{ id: SelectionAction; label: string }> = [
  { id: "explain", label: "解释" },
  { id: "summarize", label: "总结" },
  { id: "translate", label: "翻译" },
  { id: "expand", label: "扩写" },
  { id: "condense", label: "缩写" },
  { id: "custom", label: "提问" }
];

const ICON_URL = chrome.runtime.getURL("icons/yunai-icon-128.png");
const EMPTY_RESULT = "选择一个功能开始处理。";
const EMPTY_PAGE_TEXT_MESSAGE = "当前页面没有可读取的正文，可直接提问或使用截图识别。";
const MAX_PAGE_TEXT_LENGTH = 64000;
const MAX_CONTEXT_TEXT_LENGTH = 12000;
const FLOATING_ICON_SIZE = 48;
const FLOATING_ICON_MARGIN = 12;
const DRAG_THRESHOLD = 6;
let selectionUpdateTimer = 0;
let panelGeneration = 0;
const IS_TOP_FRAME = window.top === window;

let settings: YunaiSettings = DEFAULT_SETTINGS;
const renderedMessages = new WeakMap<HTMLElement, ConversationMessage>();
let selectedText = "";
let workingText = "";
let activeAction: SelectionAction = "explain";
let assistantView: AssistantView = "quickHome";
let loading = false;
let activeStreamPort: chrome.runtime.Port | null = null;
let activeStreamUsesDsh = false;
let activeStreamStartedAt = 0;
let activeAssistantMessageId = "";
let baseConversationText = "";
let dshSessionId = "";
let quickHomeContextText = "";
let activeContextFiles: AssistantContextFile[] = [];
let panelClampRaf = 0;
let pendingStreamText = "";
let streamRenderTimer = 0;
let pendingSuccessfulStream = false;
let shouldAutoScroll = true;
let focusBeforePanel: Element | null = null;
let conversationMessages: ConversationMessage[] = [];
/** 用户手动展开过的 DSH 过程区，按消息 id 保留折叠选择。 */
const assistantProcessOpen = new Map<string, boolean>();
let historySession: HistorySession | null = null;
let historySaveTimer = 0;
let failedHistorySave: { session: HistorySession; record: ConversationRecord } | null = null;
let dragState:
  | {
      pointerId: number;
      startX: number;
      startY: number;
      offsetX: number;
      offsetY: number;
      dragging: boolean;
    }
  | null = null;
let panelDragState:
  | {
      pointerId: number;
      startX: number;
      startY: number;
      offsetX: number;
      offsetY: number;
      dragging: boolean;
    }
  | null = null;
let screenshotSelectionState:
  | {
      pointerId: number;
      startX: number;
      startY: number;
      currentX: number;
      currentY: number;
    }
  | null = null;
let latestSelectionRect: DOMRect | null = null;
let latestFrameSelectionText = "";
let latestFrameSelectionAt = 0;
let suppressNextFloatingClick = false;
let selectionButtonVisible = false;
let cachedUserSkills: StoredUserSkill[] | null = null;

async function getCachedUserSkills(): Promise<StoredUserSkill[]> {
  if (cachedUserSkills !== null) return cachedUserSkills;
  const loaded = await loadStoredUserSkills().catch(() => []);
  cachedUserSkills = loaded;
  return loaded;
}

const host = document.createElement("div");
host.id = "yunai-extension-root";
const shadow = host.attachShadow({ mode: "closed" });
installShadowHostTheme(host);
document.documentElement.append(host);

const ICON_BOOT_STYLES = `
  :host { all: initial; color-scheme: light; }
  .yunai-layer { position: fixed; inset: 0; z-index: 2147483647; pointer-events: none; }
  .yunai-icon-button { position: fixed; display: none; align-items: center; justify-content: center; border: 0; border-radius: 999px; background: transparent; box-shadow: 0 8px 24px rgba(15, 23, 42, 0.14); cursor: pointer; pointer-events: auto; padding: 0; touch-action: none; user-select: none; -webkit-user-drag: none; }
  .yunai-icon-button:hover { transform: translateY(-1px); }
  .yunai-icon-button.is-dragging { cursor: grabbing; transform: none; transition: none; }
  .yunai-icon-button.is-snapping { transition: left 180ms ease, right 180ms ease, top 180ms ease; }
  .yunai-icon-button img { display: block; width: 116%; height: 116%; border-radius: 999px; }
  .yunai-selection-button { width: 34px; height: 34px; }
  .yunai-floating-button { width: 40px; height: 40px; }
  .yunai-icon-button.is-visible { display: flex; }
`;

const PANEL_TEMPLATE = `
    <section class="yunai-panel is-floating" role="dialog" aria-label="芋艿智能处理浮层">
      <div class="yunai-panel-inner">
        <header class="yunai-header">
          <div class="yunai-brand">
            <span class="yunai-panel-emblem yunai-brand-emblem" aria-hidden="true">
              <svg width="17" height="17" viewBox="0 0 128 128" fill="none">
                <path d="M59 34L66.5 56.5L89 64L66.5 71.5L59 94L51.5 71.5L29 64L51.5 56.5L59 34Z" stroke="currentColor" stroke-width="8.5" stroke-linejoin="round"/>
                <path d="M84 30V46M76 38H92" stroke="currentColor" stroke-width="8.5" stroke-linecap="round"/>
              </svg>
            </span>
            <div class="yunai-title">芋艿智能助手</div>
          </div>
          <div class="yunai-header-actions">
            <button class="yunai-theme-toggle" type="button" title="主题与深色模式" aria-label="主题与深色模式" aria-expanded="false">外观</button>
            <button class="yunai-new-chat" type="button" title="新对话" aria-label="新对话">新对话</button>
            <button class="yunai-close" type="button" title="关闭" aria-label="关闭">${getUiIcon("close")}</button>
          </div>
        </header>
        <div class="yunai-theme-drawer" role="region" aria-label="主题与深色模式设置">
          <div class="yunai-theme-drawer-row">
            <span>主题模板</span>
            <div class="yunai-seg yunai-panel-style-seg" role="group" aria-label="主题模板"></div>
          </div>
          <div class="yunai-theme-drawer-row">
            <span>深色模式</span>
            <div class="yunai-mode-switch yunai-panel-mode-switch" role="radiogroup" aria-label="深色模式"></div>
          </div>
        </div>
        <div class="yunai-body">
          <div class="yunai-context-bar">
            <span class="yunai-context-label">全新对话</span>
            <span class="yunai-context-privacy">不读取网页</span>
          </div>
          <p class="yunai-request-summary" role="status"></p>
          <div class="yunai-history-notice" role="status"><span class="yunai-history-notice-text"></span><button class="yunai-history-retry" type="button">重试保存</button></div>
          <div class="yunai-selection"></div>
          <div class="yunai-actions selection-actions"></div>
          <div class="yunai-quick-home">
            <div class="yunai-quick-input-row">
              <div class="yunai-skill-input-wrap">
                <textarea class="yunai-quick-question" rows="1" placeholder="有什么问题尽管问我" aria-autocomplete="list" aria-expanded="false"></textarea>
                <div class="yunai-skill-menu yunai-quick-skill-menu" role="listbox"></div>
              </div>
              <button class="yunai-quick-submit" type="button" title="发送" aria-label="发送">${getUiIcon("send")}</button>
            </div>
            <div class="yunai-quick-actions">
              <button class="yunai-quick-action quick-new-chat" type="button">
                <span>全新对话</span><span>清空</span>
              </button>
              <button class="yunai-quick-action primary quick-summarize" type="button">
                <span>总结当前页</span><span>全文</span>
              </button>
              <button class="yunai-quick-action quick-screen" type="button">
                <span>截图识别</span><span>OCR</span>
              </button>
            </div>
            <div class="yunai-quick-message" role="status"></div>
            <div class="yunai-quick-footer">
              <button class="yunai-shortcut-settings" type="button">设置快捷键</button>
            </div>
          </div>
          <div class="yunai-result">${EMPTY_RESULT}</div>
          <button class="yunai-scroll-latest" type="button">回到最新</button>
          <div class="yunai-footer">
            <div class="yunai-skill-input-wrap">
              <textarea class="yunai-question" rows="1" placeholder="有什么问题尽管问我" aria-autocomplete="list" aria-expanded="false"></textarea>
              <div class="yunai-skill-menu yunai-follow-up-skill-menu" role="listbox"></div>
            </div>
            <button class="yunai-tool primary ask" type="button" title="发送" aria-label="发送">${getUiIcon("send")}</button>
          </div>
        </div>
      </div>
    </section>
    <section class="yunai-screenshot-overlay" aria-live="polite">
      <div class="yunai-screenshot-stage">
        <div class="yunai-selection-rect"></div>
      </div>
      <div class="yunai-screenshot-scan"></div>
      <div class="yunai-screenshot-status">
        <strong>拖拽选择需要识别的区域</strong>
        <button class="yunai-screenshot-cancel" type="button">取消</button>
      </div>
    </section>
`;

shadow.innerHTML = `
  <style>${ICON_BOOT_STYLES}</style>
  <div class="yunai-layer">
    <button class="yunai-icon-button yunai-selection-button" type="button" title="打开芋艿">
      <img src="${ICON_URL}" alt="芋艿" draggable="false" />
    </button>
    <button class="yunai-icon-button yunai-floating-button" type="button" title="打开芋艿">
      <img src="${ICON_URL}" alt="芋艿" draggable="false" />
    </button>
  </div>
`;

function requiredElement<T extends HTMLElement>(selector: string): T {
  const element = shadow.querySelector<T>(selector);
  if (!element) throw new Error("芋艿面板缺少控件：" + selector);
  return element;
}
const layer = requiredElement<HTMLElement>(".yunai-layer");
const selectionButton = requiredElement<HTMLButtonElement>(".yunai-selection-button");
const floatingButton = requiredElement<HTMLButtonElement>(".yunai-floating-button");

interface SkillMentionMenuState {
  input: HTMLTextAreaElement;
  menu: HTMLElement;
  candidates: BuiltInSkillDefinition[];
  activeIndex: number;
  loadSequence: number;
}

let panelMounted = false;
let panel!: HTMLElement;
let panelHeader!: HTMLElement;
let selectionBox!: HTMLElement;
let contextLabel!: HTMLElement;
let contextPrivacy!: HTMLElement;
let requestSummary!: HTMLElement;
let historyNotice!: HTMLElement;
let historyNoticeText!: HTMLElement;
let historyRetryButton!: HTMLButtonElement;
let selectionActionBox!: HTMLElement;
let quickHome!: HTMLElement;
let quickQuestionInput!: HTMLTextAreaElement;
let quickSkillMenu!: HTMLElement;
let quickSubmitButton!: HTMLButtonElement;
let quickNewChatButton!: HTMLButtonElement;
let quickSummarizeButton!: HTMLButtonElement;
let quickScreenButton!: HTMLButtonElement;
let shortcutSettingsButton!: HTMLButtonElement;
let quickMessage!: HTMLElement;
let resultBox!: HTMLElement;
let scrollLatestButton!: HTMLButtonElement;
let headerNewChatButton!: HTMLButtonElement;
let closeButton!: HTMLButtonElement;
let questionInput!: HTMLTextAreaElement;
let followUpSkillMenu!: HTMLElement;
let askButton!: HTMLButtonElement;
let screenshotOverlay!: HTMLElement;
let screenshotStage!: HTMLElement;
let screenshotStatus!: HTMLElement;
let screenshotCancelButton!: HTMLButtonElement;
let screenshotSelectionRect!: HTMLElement;
let quickSkillMentionState!: SkillMentionMenuState;
let followUpSkillMentionState!: SkillMentionMenuState;
let panelResizeObserver: ResizeObserver | null = null;

function ensurePanelMounted(): void {
  if (panelMounted) return;
  panelMounted = true;
  const styleEl = shadow.querySelector("style");
  if (styleEl) {
    styleEl.textContent = `:host { all: initial; }\n${uiStyles}\n${panelStyles}\n${contentLayoutStyles}\n${processStyles}\n${markdownStyles}`;
  }
  const tpl = document.createElement("template");
  tpl.innerHTML = PANEL_TEMPLATE;
  layer.append(tpl.content);

  panel = requiredElement<HTMLElement>(".yunai-panel");
  panelHeader = requiredElement<HTMLElement>(".yunai-header");
  selectionBox = requiredElement<HTMLElement>(".yunai-selection");
  contextLabel = requiredElement<HTMLElement>(".yunai-context-label");
  contextPrivacy = requiredElement<HTMLElement>(".yunai-context-privacy");
  requestSummary = requiredElement<HTMLElement>(".yunai-request-summary");
  historyNotice = requiredElement<HTMLElement>(".yunai-history-notice");
  historyNoticeText = requiredElement<HTMLElement>(".yunai-history-notice-text");
  historyRetryButton = requiredElement<HTMLButtonElement>(".yunai-history-retry");
  selectionActionBox = requiredElement<HTMLElement>(".selection-actions");
  quickHome = requiredElement<HTMLElement>(".yunai-quick-home");
  quickQuestionInput = requiredElement<HTMLTextAreaElement>(".yunai-quick-question");
  quickSkillMenu = requiredElement<HTMLElement>(".yunai-quick-skill-menu");
  quickSubmitButton = requiredElement<HTMLButtonElement>(".yunai-quick-submit");
  quickNewChatButton = requiredElement<HTMLButtonElement>(".quick-new-chat");
  quickSummarizeButton = requiredElement<HTMLButtonElement>(".quick-summarize");
  quickScreenButton = requiredElement<HTMLButtonElement>(".quick-screen");
  shortcutSettingsButton = requiredElement<HTMLButtonElement>(".yunai-shortcut-settings");
  quickMessage = requiredElement<HTMLElement>(".yunai-quick-message");
  resultBox = requiredElement<HTMLElement>(".yunai-result");
  scrollLatestButton = requiredElement<HTMLButtonElement>(".yunai-scroll-latest");
  headerNewChatButton = requiredElement<HTMLButtonElement>(".yunai-new-chat");
  closeButton = requiredElement<HTMLButtonElement>(".yunai-close");
  questionInput = requiredElement<HTMLTextAreaElement>(".yunai-question");
  followUpSkillMenu = requiredElement<HTMLElement>(".yunai-follow-up-skill-menu");
  askButton = requiredElement<HTMLButtonElement>(".yunai-tool.ask");
  screenshotOverlay = requiredElement<HTMLElement>(".yunai-screenshot-overlay");
  screenshotStage = requiredElement<HTMLElement>(".yunai-screenshot-stage");
  screenshotStatus = requiredElement<HTMLElement>(".yunai-screenshot-status strong");
  screenshotCancelButton = requiredElement<HTMLButtonElement>(".yunai-screenshot-cancel");
  screenshotSelectionRect = requiredElement<HTMLElement>(".yunai-selection-rect");

  quickSkillMentionState = {
    input: quickQuestionInput,
    menu: quickSkillMenu,
    candidates: [],
    activeIndex: 0,
    loadSequence: 0
  };
  followUpSkillMentionState = {
    input: questionInput,
    menu: followUpSkillMenu,
    candidates: [],
    activeIndex: 0,
    loadSequence: 0
  };

  setupSkillMentionMenu(quickSkillMentionState);
  setupSkillMentionMenu(followUpSkillMentionState);
  panelResizeObserver =
    typeof ResizeObserver === "function" ? new ResizeObserver(() => scheduleFloatingPanelClamp()) : null;
  panelResizeObserver?.observe(panel);

  for (const action of SELECTION_ACTIONS) {
    const button = document.createElement("button");
    button.className = "yunai-action";
    button.type = "button";
    button.textContent = action.label;
    button.dataset.action = action.id;
    button.addEventListener("click", () => {
      if (action.id === "custom" && assistantView === "selectionActions" && !conversationMessages.length) {
        activeAction = "custom";
        updateActiveAction("custom");
        shadow.querySelector<HTMLElement>(".yunai-footer")?.classList.add("is-visible");
        questionInput.placeholder = "针对所选文字输入问题，Enter 发送";
        questionInput.focus();
        scheduleFloatingPanelClamp();
        return;
      }
      void runAction(action.id, "selection");
    });
    selectionActionBox.append(button);
  }

  panelHeader.addEventListener("pointerdown", onPanelPointerDown);
  screenshotStage.addEventListener("pointerdown", onScreenshotPointerDown);
  screenshotCancelButton.addEventListener("click", () => hideScreenshotOverlay());
  headerNewChatButton.addEventListener("click", () => {
    if (loading) stopActiveStream();
    startNewQuickHomeConversation();
    setAssistantView("quickHome");
  });
  const headerThemeButton = requiredElement<HTMLButtonElement>(".yunai-theme-toggle");
  const themeDrawer = requiredElement<HTMLElement>(".yunai-theme-drawer");
  const panelStyleSeg = requiredElement<HTMLElement>(".yunai-panel-style-seg");
  const panelModeSwitch = requiredElement<HTMLElement>(".yunai-panel-mode-switch");
  const renderPanelThemeControls = () => {
    const curStyle = settings.appearance?.style ?? "antigravity";
    const curMode = settings.appearance?.mode ?? "system";
    panelStyleSeg.replaceChildren(
      ...THEME_STYLE_OPTIONS.map((opt) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = opt.label;
        const active = curStyle === opt.id;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-pressed", String(active));
        btn.addEventListener("click", () => {
          void updateAppearanceInStorage({ style: opt.id as ThemeStyle }).then((next) => {
            settings = { ...settings, appearance: next };
            applyThemeToElement(host, next);
            renderPanelThemeControls();
          });
        });
        return btn;
      })
    );
    panelModeSwitch.replaceChildren(
      ...THEME_MODE_OPTIONS.map((opt) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.setAttribute("role", "radio");
        const active = curMode === opt.id;
        btn.classList.toggle("is-active", active);
        btn.setAttribute("aria-checked", String(active));
        const dot = document.createElement("span");
        dot.className = "yunai-mode-dot";
        dot.setAttribute("aria-hidden", "true");
        btn.append(dot, document.createTextNode(opt.label));
        btn.addEventListener("click", () => {
          void updateAppearanceInStorage({ mode: opt.id as ThemeMode }).then((next) => {
            settings = { ...settings, appearance: next };
            applyThemeToElement(host, next);
            renderPanelThemeControls();
          });
        });
        return btn;
      })
    );
  };
  renderPanelThemeControls();
  headerThemeButton.addEventListener("click", () => {
    const open = themeDrawer.classList.toggle("is-open");
    headerThemeButton.setAttribute("aria-expanded", String(open));
    if (open) renderPanelThemeControls();
  });
  closeButton.addEventListener("click", closePanel);
  historyRetryButton.addEventListener("click", retryFailedHistorySave);
  resultBox.addEventListener("click", (event) => void handleResultActionClick(event));
  resultBox.addEventListener("scroll", () => {
    shouldAutoScroll = resultBox.scrollHeight - resultBox.scrollTop - resultBox.clientHeight < 72;
    scrollLatestButton.classList.toggle("is-visible", !shouldAutoScroll);
  });
  scrollLatestButton.addEventListener("click", () => {
    shouldAutoScroll = true;
    resultBox.scrollTop = resultBox.scrollHeight;
    scrollLatestButton.classList.remove("is-visible");
  });
  quickSubmitButton.addEventListener("click", () => {
    if (loading) {
      stopActiveStream();
      return;
    }
    void askQuickHomeQuestion();
  });
  quickNewChatButton.addEventListener("click", startNewQuickHomeConversation);
  quickSummarizeButton.addEventListener("click", () => void runQuickHomeSummary());
  quickScreenButton.addEventListener("click", () => void startQuickScreenExplain());
  shortcutSettingsButton.addEventListener("click", () => void openShortcutSettings());
  quickQuestionInput.addEventListener("keydown", (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    if (handleSkillMentionKeydown(quickSkillMentionState, event)) return;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (loading) {
        stopActiveStream();
        return;
      }
      void askQuickHomeQuestion();
    }
  });
  quickQuestionInput.addEventListener("input", () => {
    autoResizeTextarea(quickQuestionInput);
    void refreshSkillMentionMenu(quickSkillMentionState);
  });
  askButton.addEventListener("click", () => {
    if (loading) {
      stopActiveStream();
      return;
    }
    void askFollowUp();
  });
  questionInput.addEventListener("keydown", (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    if (handleSkillMentionKeydown(followUpSkillMentionState, event)) return;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (loading) {
        stopActiveStream();
        return;
      }
      void askFollowUp();
    }
  });
  questionInput.addEventListener("input", () => {
    autoResizeTextarea(questionInput);
    void refreshSkillMentionMenu(followUpSkillMentionState);
  });
}

void initialize();

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") {
    return;
  }
  if (changes[YUNAI_USER_SKILLS_KEY]) {
    cachedUserSkills = null;
  }
  if (!changes[YUNAI_SETTINGS_KEY]) {
    return;
  }

  settings = mergeSettings(changes[YUNAI_SETTINGS_KEY].newValue as Partial<YunaiSettings>);
  if (applyDomainExclusion()) {
    return;
  }
  applyFloatingButtonVisibility();
  if (!settings.showSelectionButton) {
    hideSelectionButton();
  }
});

chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
  if (message.type === "yunai:ping") {
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === "yunai:collectFrameText") {
    sendResponse({ ok: true, text: isCurrentDomainExcluded() ? "" : collectLocalPageText() });
    return false;
  }

  if (message.type === "yunai:frameSelectionChanged") {
    if (IS_TOP_FRAME) {
      handleFrameSelection(message.payload.text, message.payload.rect);
    }
    sendResponse({ ok: true });
    return false;
  }

  if (message.type === "yunai:readSelectionFromPage") {
    sendResponse({ ok: true, ...(isCurrentDomainExcluded() ? { text: "" } : readSelectionFromPage()) });
    return false;
  }

  if (message.type === "yunai:screenshotOcrStatus") {
    if (IS_TOP_FRAME) {
      handleScreenshotOcrStatus(message.payload);
    }
    sendResponse({ ok: true });
    return false;
  }

  if (message.type !== "yunai:openAssistant") {
    return false;
  }

  if (isCurrentDomainExcluded()) {
    sendResponse({ ok: false, error: "当前站点已在排除规则中。" });
    return false;
  }

  try { assertPageAssistantPayload(message.payload); }
  catch (cause) {
    sendResponse({ ok: false, error: cause instanceof Error ? cause.message : "请在侧栏发送材料。" });
    return false;
  }

  if (message.payload.conversationId) {
    void resumeConversation(message.payload.conversationId)
      .then(() => sendResponse({ ok: true }))
      .catch((error: unknown) => sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : "恢复历史对话失败。"
      }));
    return true;
  }

  void openAssistantFromMessage(
    message.payload.mode,
    message.payload.source === "toolbar" ? "toolbar" : "shortcut",
    message.payload.selectedText,
    message.payload.autoRunAction,
    message.payload.initialQuestion,
    message.payload.autoSubmit,
    message.payload.includePageContext,
    message.payload.selectionReadSource,
    message.payload.selectionReadError,
    message.payload.contextFiles
  );
  sendResponse({ ok: true });
  return false;
});

let pageAddress = location.href;
function clearPreviousPage(): void {
  if (pageAddress === location.href) return;
  pageAddress = location.href;
  if (loading) finishStoppedStream("页面已切换");
  closePanel();
  resetConversation(false);
  hideSelectionButton();
  latestFrameSelectionText = selectedText = workingText = quickHomeContextText = "";
  latestFrameSelectionAt = 0;
  latestSelectionRect = null;
  activeContextFiles = [];
  if (panelMounted) questionInput.value = quickQuestionInput.value = "";
}
(window as Window & { navigation?: EventTarget }).navigation?.addEventListener("currententrychange", clearPreviousPage);
window.addEventListener("popstate", clearPreviousPage);
window.addEventListener("hashchange", clearPreviousPage);
document.addEventListener("pointerup", scheduleSelectionUpdate, true);
document.addEventListener("mouseup", scheduleSelectionUpdate, true);
document.addEventListener("touchend", scheduleSelectionUpdate, true);
document.addEventListener(
  "pointerdown",
  (event) => {
    const path = event.composedPath();
    if (!path.includes(host)) {
      hideSelectionButton();
    }
  },
  true
);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (panelMounted && panel.querySelector("dialog[open]")) return;
    if (panelMounted && screenshotOverlay.classList.contains("is-visible")) {
      hideScreenshotOverlay();
      return;
    }

    closePanel();
    hideSelectionButton();
    return;
  }

});
document.addEventListener("keyup", scheduleSelectionUpdate);
document.addEventListener("keydown", (event) => {
  if (!panelMounted || event.key !== "Tab" || !panel.classList.contains("is-open") || panel.querySelector("dialog[open]")) {
    return;
  }
  const focusable = Array.from(
    shadow.querySelectorAll<HTMLElement>(
      ".yunai-panel button:not(:disabled), .yunai-panel textarea:not(:disabled), .yunai-panel input:not(:disabled), .yunai-panel select:not(:disabled), .yunai-panel summary, .yunai-panel a[href], .yunai-panel [tabindex]:not([tabindex='-1'])"
    )
  ).filter((element) => element.offsetParent !== null);
  if (!focusable.length) {
    return;
  }
  const currentIndex = focusable.indexOf(shadow.activeElement as HTMLElement);
  if (currentIndex < 0) return;
  const nextIndex = event.shiftKey
    ? currentIndex <= 0
      ? focusable.length - 1
      : currentIndex - 1
    : currentIndex >= focusable.length - 1
      ? 0
      : currentIndex + 1;
  event.preventDefault();
  focusable[nextIndex]?.focus();
});
document.addEventListener("selectionchange", scheduleSelectionUpdate, true);
document.addEventListener("scroll", () => hideSelectionButton(), true);
window.addEventListener("resize", () => {
  positionFloatingButtonFromSettings();
  if (panelMounted && panel.classList.contains("is-open") && settings.windowMode === "floating") {
    scheduleFloatingPanelClamp();
  }
});

selectionButton.addEventListener("click", (event) => {
  event.preventDefault();
  event.stopPropagation();
  openAssistant("selection");
});

floatingButton.addEventListener("click", (event) => {
  event.preventDefault();
  event.stopPropagation();
  if (suppressNextFloatingClick) {
    suppressNextFloatingClick = false;
    return;
  }
  void openFloatingButtonAssistant();
});
floatingButton.addEventListener("pointerdown", onFloatingPointerDown);
window.addEventListener("pagehide", () => saveHistoryNow());

function setupSkillMentionMenu(state: SkillMentionMenuState): void {
  state.input.addEventListener("click", () => void refreshSkillMentionMenu(state));
  state.input.addEventListener("focus", () => void refreshSkillMentionMenu(state));
  state.input.addEventListener("blur", () => window.setTimeout(() => hideSkillMentionMenu(state), 100));
}

async function refreshSkillMentionMenu(state: SkillMentionMenuState): Promise<void> {
  const range = getSkillMentionRange(state.input.value, state.input.selectionStart ?? state.input.value.length);
  if (!range) {
    hideSkillMentionMenu(state);
    return;
  }
  const sequence = ++state.loadSequence;
  const userSkills = await getCachedUserSkills();
  if (sequence !== state.loadSequence) return;
  const currentRange = getSkillMentionRange(state.input.value, state.input.selectionStart ?? state.input.value.length);
  if (!currentRange || currentRange.query !== range.query) return;
  state.candidates = filterSkillMentions([...listBuiltInSkills(), ...userSkills], range.query);
  state.activeIndex = 0;
  renderSkillMentionMenu(state);
}

function renderSkillMentionMenu(state: SkillMentionMenuState): void {
  state.menu.replaceChildren();
  if (!state.candidates.length) {
    const empty = document.createElement("div");
    empty.className = "yunai-skill-option-description";
    empty.textContent = "未找到匹配的 Skill";
    empty.style.padding = "9px";
    state.menu.append(empty);
  } else {
    state.candidates.forEach((skill, index) => {
      const option = document.createElement("button");
      option.type = "button";
      option.className = `yunai-skill-option${index === state.activeIndex ? " is-active" : ""}`;
      option.setAttribute("role", "option");
      option.setAttribute("aria-selected", String(index === state.activeIndex));
      const copy = document.createElement("span");
      copy.className = "yunai-skill-option-copy";
      const name = document.createElement("span");
      name.className = "yunai-skill-option-name";
      name.textContent = `@${skill.name}`;
      const description = document.createElement("span");
      description.className = "yunai-skill-option-description";
      description.textContent = skill.description;
      const source = document.createElement("span");
      source.className = "yunai-skill-option-source";
      source.textContent = "source" in skill && skill.source === "user" ? "自定义" : "内置";
      copy.append(name, description);
      option.append(copy, source);
      option.addEventListener("pointerdown", (event) => {
        event.preventDefault();
        selectSkillMention(state, index);
      });
      state.menu.append(option);
    });
  }
  state.menu.classList.add("is-visible");
  state.input.setAttribute("aria-expanded", "true");
}

function handleSkillMentionKeydown(state: SkillMentionMenuState, event: KeyboardEvent): boolean {
  if (!state.menu.classList.contains("is-visible")) return false;
  if (event.key === "Escape") {
    event.preventDefault();
    event.stopPropagation();
    hideSkillMentionMenu(state);
    return true;
  }
  if (!state.candidates.length) return false;
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    const direction = event.key === "ArrowDown" ? 1 : -1;
    state.activeIndex = (state.activeIndex + direction + state.candidates.length) % state.candidates.length;
    renderSkillMentionMenu(state);
    state.menu.querySelector<HTMLElement>(".yunai-skill-option.is-active")?.scrollIntoView({ block: "nearest" });
    return true;
  }
  if (event.key === "Enter" || event.key === "Tab") {
    event.preventDefault();
    selectSkillMention(state, state.activeIndex);
    return true;
  }
  return false;
}

function selectSkillMention(state: SkillMentionMenuState, index: number): void {
  const skill = state.candidates[index];
  const range = getSkillMentionRange(state.input.value, state.input.selectionStart ?? state.input.value.length);
  if (!skill || !range) return;
  const inserted = insertSkillMention(state.input.value, range, skill.name);
  state.input.value = inserted.value;
  state.input.setSelectionRange(inserted.caret, inserted.caret);
  autoResizeTextarea(state.input);
  hideSkillMentionMenu(state);
  state.input.focus();
}

function hideSkillMentionMenu(state: SkillMentionMenuState): void {
  state.loadSequence += 1;
  state.menu.classList.remove("is-visible");
  state.input.setAttribute("aria-expanded", "false");
}

async function initialize(): Promise<void> {
  const result = await chrome.storage.local.get(YUNAI_SETTINGS_KEY);
  settings = mergeSettings(result[YUNAI_SETTINGS_KEY] as Partial<YunaiSettings> | undefined);
  if (applyDomainExclusion()) {
    return;
  }
  applyFloatingButtonVisibility();
}

function isCurrentDomainExcluded(): boolean {
  return isDomainExcluded(location.hostname, settings.excludedDomains);
}

function applyDomainExclusion(): boolean {
  if (isCurrentDomainExcluded()) {
    hideSelectionButton();
    closePanel();
    panelResizeObserver?.disconnect();
    host.remove();
    return true;
  }

  if (!host.isConnected) {
    document.documentElement.append(host);
  }
  return false;
}

function applyFloatingButtonVisibility(): void {
  floatingButton.classList.toggle("is-visible", settings.floatingButtonEnabled && IS_TOP_FRAME);
  positionFloatingButtonFromSettings();
}

function positionFloatingButtonFromSettings(): void {
  const y = clamp(
    settings.floatingIconPosition.y,
    FLOATING_ICON_MARGIN,
    window.innerHeight - FLOATING_ICON_SIZE - FLOATING_ICON_MARGIN
  );
  floatingButton.style.top = `${y}px`;
  floatingButton.style.bottom = "";

  if (settings.floatingIconPosition.side === "left") {
    floatingButton.style.left = `${FLOATING_ICON_MARGIN}px`;
    floatingButton.style.right = "";
  } else {
    floatingButton.style.left = "";
    floatingButton.style.right = `${FLOATING_ICON_MARGIN}px`;
  }
}

function scheduleSelectionUpdate(): void {
  window.clearTimeout(selectionUpdateTimer);
  selectionUpdateTimer = window.setTimeout(updateSelection, 30);
}

function updateSelection(): void {
  if (!settings.showSelectionButton || (panelMounted && panel.classList.contains("is-open")) || isCurrentDomainExcluded()) {
    hideSelectionButton();
    return;
  }

  const selection = getCurrentSelection();

  if (!selection) {
    hideSelectionButton();
    latestSelectionRect = null;
    return;
  }

  selectedText = selection.text;
  latestSelectionRect = selection.rect;
  positionSelectionButton(selection.rect);
}

function getCurrentSelection(): { text: string; rect: DOMRect } | null {
  const selection = window.getSelection();
  const text = selection?.toString().trim() ?? "";

  if (selection && selection.rangeCount > 0 && text.length > 0) {
    const rect = getVisibleRect(selection.getRangeAt(0));

    if (rect) {
      return { text, rect };
    }
  }

  return getEditableSelection();
}

function readSelectionFromPage(): {
  text: string;
  source?: SelectionReadSource;
} {
  const selection = getCurrentSelection();

  if (selection?.text.trim()) {
    selectedText = selection.text.trim();
    latestSelectionRect = selection.rect;
    return { text: selectedText, source: "selectionApi" };
  }

  if (latestFrameSelectionText && Date.now() - latestFrameSelectionAt < 30000) {
    return { text: latestFrameSelectionText, source: "frameBridge" };
  }

  return { text: "" };
}

function getVisibleRect(range: Range): DOMRect | null {
  const rects = Array.from(range.getClientRects()).filter(
    (rect) => rect.width > 0 && rect.height > 0
  );
  const rect = rects.at(-1) ?? range.getBoundingClientRect();

  if (!rect || rect.width === 0 || rect.height === 0) {
    return null;
  }

  return rect;
}

function getEditableSelection(): { text: string; rect: DOMRect } | null {
  const element = getDeepActiveElement();

  if (!element || !isTextSelectionElement(element)) {
    return null;
  }

  const start = element.selectionStart ?? 0;
  const end = element.selectionEnd ?? 0;

  if (start === end) {
    return null;
  }

  const text = element.value.slice(Math.min(start, end), Math.max(start, end)).trim();

  if (!text) {
    return null;
  }

  const rect = element.getBoundingClientRect();

  if (!rect || rect.width === 0 || rect.height === 0) {
    return null;
  }

  return { text, rect };
}

function getDeepActiveElement(root: Document | ShadowRoot = document): Element | null {
  const activeElement = root.activeElement;
  const shadowRoot = activeElement?.shadowRoot;

  if (shadowRoot?.activeElement) {
    return getDeepActiveElement(shadowRoot);
  }

  return activeElement;
}

function isTextSelectionElement(element: Element): element is HTMLInputElement | HTMLTextAreaElement {
  if (element instanceof HTMLTextAreaElement) {
    return !/password|one-time-code/i.test(element.autocomplete);
  }

  if (!(element instanceof HTMLInputElement)) {
    return false;
  }

  if (/password|one-time-code/i.test(element.autocomplete)) {
    return false;
  }

  return ["", "text", "search", "url", "tel", "email"].includes(element.type);
}

function positionSelectionButton(rect: DOMRect): void {
  const left = Math.min(window.innerWidth - 42, Math.max(8, rect.right + 8));
  const top = Math.min(window.innerHeight - 42, Math.max(8, rect.bottom + 8));
  selectionButton.style.left = `${left}px`;
  selectionButton.style.top = `${top}px`;
  selectionButton.classList.add("is-visible");
  selectionButtonVisible = true;
}

function hideSelectionButton(): void {
  if (!selectionButtonVisible) return;
  selectionButtonVisible = false;
  selectionButton.classList.remove("is-visible");
}

function openAssistant(triggerSource: TriggerSource): void {
  ensurePanelMounted();
  panelGeneration++;
  if (loading) closePanel();
  resetConversation();
  hideHistoryNotice();
  hideSelectionButton();
  workingText = selectedText.trim();
  const hasSelection = workingText.length > 0;
  const hasAddedFiles = !hasSelection && activeContextFiles.length > 0;
  const hasAddedContext = !hasSelection && (quickHomeContextText.trim().length > 0 || hasAddedFiles);
  const contextText = hasSelection ? selectedText : quickHomeContextText;

  contextLabel.textContent = hasSelection
    ? `已选文字 · ${workingText.length} 字`
    : hasAddedContext
      ? hasAddedFiles
        ? `已添加 ${activeContextFiles.length} 个文件`
        : `已添加资料 · ${quickHomeContextText.length} 字`
      : "全新对话";
  contextPrivacy.textContent = hasSelection || hasAddedContext ? "按需读取" : "不读取网页";

  renderSelectedContext(contextText, hasAddedFiles ? activeContextFiles : []);
  activeAction = hasSelection ? resolveSitePreference(settings.siteActionPreferences, location.hostname)?.defaultAction ?? "explain" : "custom";
  updateActiveAction(activeAction);
  requestSummary.textContent = `本次服务：${getSelectedServiceLabel(settings)}。${describeAssistantContext(contextText, activeContextFiles)}`;
  selectionBox.classList.toggle("is-empty", !hasSelection && !hasAddedContext);
  resultBox.classList.remove("yunai-error", "is-loading", "is-stopped");
  resultBox.dataset.loading = "";
  resultBox.dataset.stopped = "";
  questionInput.value = "";
  quickQuestionInput.value = "";
  autoResizeTextarea(questionInput);
  autoResizeTextarea(quickQuestionInput);
  setAssistantView(hasSelection ? "selectionActions" : "quickHome");
  updatePanelMode();

  if (settings.windowMode === "floating") {
    positionFloatingPanel(triggerSource);
  }

  focusBeforePanel = document.activeElement;
  panel.classList.add("is-open");
  scheduleFloatingPanelClamp();
  window.requestAnimationFrame(() => {
    (assistantView === "quickHome" ? quickQuestionInput : closeButton).focus();
  });
}

async function resumeConversation(id: string): Promise<void> {
  if (historySession?.id === id && conversationMessages.length) {
    panel.classList.add("is-open");
    setAssistantView("result");
    renderConversation();
    questionInput.focus();
    return;
  }

  const response = await chrome.runtime.sendMessage({
    type: "yunai:getConversation",
    payload: { id }
  } satisfies RuntimeMessage) as { ok?: boolean; record?: ConversationRecord | null; error?: string };
  if (!response.ok) throw new Error(response.error ?? "读取历史对话失败。");
  if (!response.record) throw new Error("这段历史对话已不存在。");
  const record = response.record;
  assertPageConversation(record);

  selectedText = "";
  quickHomeContextText = "";
  activeContextFiles = [];
  openAssistant("toolbar");
  const interrupted = record.messages.some((message) => message.status === "streaming");
  conversationMessages = record.messages.map((message) => ({
    ...message,
    status: message.status === "streaming" ? "stopped" : message.status,
    content: message.status === "streaming" && !message.content.trim()
      ? "上次回答在页面关闭前中断。"
      : message.content
  }));
  historySession = {
    id: record.id,
    createdAt: record.createdAt,
    revision: record.revision,
    title: record.title,
    queue: Promise.resolve()
  };
  baseConversationText = record.baseConversationText;
  if (dshSessionId && dshSessionId !== record.dshSessionId) archiveDshSession(dshSessionId);
  dshSessionId = record.dshSessionId ?? "";
  const lastAssistant = [...conversationMessages].reverse().find((message) => message.role === "assistant");
  activeAction = lastAssistant?.action ?? "custom";
  workingText = lastAssistant?.sourceText || baseConversationText;
  activeContextFiles = lastAssistant?.sourceFiles ? [...lastAssistant.sourceFiles] : [];
  contextLabel.textContent = record.contextLabel || `历史对话 · ${record.title}`;
  contextPrivacy.textContent = record.contextPrivacy || "本地记录";
  selectionBox.textContent = "";
  selectionBox.classList.add("is-empty");
  resultBox.classList.toggle("is-stopped", lastAssistant?.status === "stopped");
  resultBox.dataset.stopped = lastAssistant?.status === "stopped" ? "上次生成已中断" : "";
  updateActiveAction(activeAction);
  setAssistantView("result");
  renderConversation();
  questionInput.focus();
  if (interrupted) saveHistoryNow();
}

async function openFloatingButtonAssistant(): Promise<void> {
  selectedText = "";
  quickHomeContextText = "";
  activeContextFiles = [];
  const response = (await chrome.runtime
    .sendMessage({ type: "yunai:readActiveSelection" } satisfies RuntimeMessage)
    .catch(() => null)) as {
    ok?: boolean;
    text?: string;
    source?: SelectionReadSource;
    error?: string;
  } | null;

  if (response?.text?.trim()) {
    selectedText = response.text.trim();
    latestSelectionRect = floatingButton.getBoundingClientRect();
    openAssistant("floatingButton");
    return;
  }

  openAssistant("floatingButton");
  if (response?.error) {
    setQuickHomeMessage(response.error);
  }
}

async function openAssistantFromMessage(
  mode: "explore" | "chat" | "analysis",
  triggerSource: "shortcut" | "toolbar",
  messageSelectedText?: string,
  autoRunAction?: SelectionAction,
  initialQuestion?: string,
  autoSubmit?: boolean,
  includePageContext?: boolean,
  _selectionReadSource?: SelectionReadSource,
  selectionReadError?: string,
  contextFiles: AssistantContextFile[] = []
): Promise<void> {
  const selection = getCurrentSelection();
  const usesSelectedText = mode === "explore" || mode === "analysis";
  activeContextFiles = mode === "chat" ? contextFiles : [];
  quickHomeContextText = mode === "chat"
    ? messageSelectedText?.trim() || buildAssistantFileContext(activeContextFiles, MAX_CONTEXT_TEXT_LENGTH)
    : "";
  selectedText = usesSelectedText ? messageSelectedText?.trim() || selection?.text || "" : "";
  if (usesSelectedText && !messageSelectedText && selection?.rect) {
    latestSelectionRect = selection.rect;
  }
  const source = mode === "explore" && !messageSelectedText && selection?.text ? "selection" : triggerSource;
  openAssistant(source);
  const generation = panelGeneration;
  if (selectionReadError && !selectedText.trim()) {
    setQuickHomeMessage(selectionReadError);
  }

  if (mode === "chat") {
    window.setTimeout(() => {
      if (generation !== panelGeneration) return;
      (assistantView === "quickHome" ? quickQuestionInput : questionInput).focus();
    }, 40);
  }

  if (autoRunAction && selectedText.trim()) {
    window.setTimeout(() => {
      if (generation !== panelGeneration) return;
      void runAction(autoRunAction, triggerSource);
    }, 80);
  }

  const question = initialQuestion?.trim();
  if (mode === "chat" && question) {
    if (autoSubmit && selectionReadError && !messageSelectedText?.trim()) {
      quickQuestionInput.value = question;
      questionInput.value = question;
      autoResizeTextarea(quickQuestionInput);
      autoResizeTextarea(questionInput);
      setQuickHomeMessage(selectionReadError);
    } else if (autoSubmit) {
      await submitInitialQuestion(
        question,
        triggerSource,
        messageSelectedText?.trim() || quickHomeContextText,
        includePageContext
      );
    } else {
      quickQuestionInput.value = question;
      questionInput.value = question;
      autoResizeTextarea(quickQuestionInput);
      autoResizeTextarea(questionInput);
    }
  }
}

function handleScreenshotOcrStatus(
  payload: Extract<RuntimeMessage, { type: "yunai:screenshotOcrStatus" }>["payload"]
): void {
  ensurePanelMounted();
  screenshotOverlay.classList.remove("is-error", "is-selecting", "is-capturing-screen");
  screenshotSelectionRect.classList.remove("is-visible");

  if (payload.status === "capturing") {
    screenshotStatus.textContent = "正在截取当前屏幕";
    screenshotOverlay.classList.add("is-visible");
    return;
  }

  if (payload.status === "selecting") {
    screenshotStatus.textContent = "拖拽选择需要识别的区域";
    screenshotOverlay.classList.add("is-visible", "is-selecting");
    return;
  }

  if (payload.status === "recognizing") {
    screenshotStatus.textContent = "正在本地识别文字";
    screenshotOverlay.classList.add("is-visible");
    return;
  }

  screenshotOverlay.classList.add("is-visible", "is-error");
  screenshotStatus.textContent = payload.error;
  window.setTimeout(() => hideScreenshotOverlay(), 2600);
}

function hideScreenshotOverlay(): void {
  if (!panelMounted) return;
  const pointerId = screenshotSelectionState?.pointerId;
  screenshotOverlay.classList.remove("is-visible", "is-error", "is-selecting", "is-capturing-screen");
  screenshotSelectionRect.classList.remove("is-visible");
  screenshotSelectionState = null;
  if (pointerId !== undefined) {
    releaseScreenshotPointer(pointerId);
  }
  screenshotStage.removeEventListener("pointermove", onScreenshotPointerMove);
  screenshotStage.removeEventListener("pointerup", onScreenshotPointerUp);
  screenshotStage.removeEventListener("pointercancel", onScreenshotPointerCancel);
}

function onScreenshotPointerDown(event: PointerEvent): void {
  if (
    !screenshotOverlay.classList.contains("is-visible") ||
    !screenshotOverlay.classList.contains("is-selecting")
  ) {
    return;
  }

  event.preventDefault();
  event.stopPropagation();
  const point = getViewportPoint(event);
  screenshotSelectionState = {
    pointerId: event.pointerId,
    startX: point.x,
    startY: point.y,
    currentX: point.x,
    currentY: point.y
  };
  screenshotStage.setPointerCapture?.(event.pointerId);
  screenshotStage.addEventListener("pointermove", onScreenshotPointerMove);
  screenshotStage.addEventListener("pointerup", onScreenshotPointerUp);
  screenshotStage.addEventListener("pointercancel", onScreenshotPointerCancel);
  updateScreenshotSelectionRect();
}

function onScreenshotPointerMove(event: PointerEvent): void {
  if (!screenshotSelectionState || event.pointerId !== screenshotSelectionState.pointerId) {
    return;
  }

  event.preventDefault();
  const point = getViewportPoint(event);
  screenshotSelectionState.currentX = point.x;
  screenshotSelectionState.currentY = point.y;
  updateScreenshotSelectionRect();
}

function onScreenshotPointerUp(event: PointerEvent): void {
  if (!screenshotSelectionState || event.pointerId !== screenshotSelectionState.pointerId) {
    return;
  }

  event.preventDefault();
  event.stopPropagation();
  const rect = getScreenshotSelectionRect();
  releaseScreenshotPointer(event.pointerId);
  screenshotStage.removeEventListener("pointermove", onScreenshotPointerMove);
  screenshotStage.removeEventListener("pointerup", onScreenshotPointerUp);
  screenshotStage.removeEventListener("pointercancel", onScreenshotPointerCancel);
  screenshotSelectionState = null;

  if (!rect || rect.width < 16 || rect.height < 16) {
    screenshotSelectionRect.classList.remove("is-visible");
    screenshotStatus.textContent = "选择范围太小，请重新选择";
    return;
  }

  void recognizeScreenshotSelection(rect);
}

function onScreenshotPointerCancel(event: PointerEvent): void {
  if (!screenshotSelectionState || event.pointerId !== screenshotSelectionState.pointerId) {
    return;
  }

  releaseScreenshotPointer(event.pointerId);
  screenshotStage.removeEventListener("pointermove", onScreenshotPointerMove);
  screenshotStage.removeEventListener("pointerup", onScreenshotPointerUp);
  screenshotStage.removeEventListener("pointercancel", onScreenshotPointerCancel);
  screenshotSelectionState = null;
  screenshotSelectionRect.classList.remove("is-visible");
}

function releaseScreenshotPointer(pointerId: number): void {
  try {
    if (screenshotStage.hasPointerCapture?.(pointerId)) {
      screenshotStage.releasePointerCapture(pointerId);
    }
  } catch {
    // The capture may already be released if the browser cancels the pointer.
  }
}

function getViewportPoint(event: PointerEvent): { x: number; y: number } {
  return {
    x: clamp(event.clientX, 0, window.innerWidth),
    y: clamp(event.clientY, 0, window.innerHeight)
  };
}

function updateScreenshotSelectionRect(): void {
  const rect = getScreenshotSelectionRect();
  if (!rect) {
    return;
  }

  screenshotSelectionRect.style.left = `${rect.left}px`;
  screenshotSelectionRect.style.top = `${rect.top}px`;
  screenshotSelectionRect.style.width = `${rect.width}px`;
  screenshotSelectionRect.style.height = `${rect.height}px`;
  screenshotSelectionRect.classList.add("is-visible");
}

function getScreenshotSelectionRect():
  | {
      left: number;
      top: number;
      width: number;
      height: number;
    }
  | null {
  if (!screenshotSelectionState) {
    return null;
  }

  const left = Math.min(screenshotSelectionState.startX, screenshotSelectionState.currentX);
  const top = Math.min(screenshotSelectionState.startY, screenshotSelectionState.currentY);
  const width = Math.abs(screenshotSelectionState.currentX - screenshotSelectionState.startX);
  const height = Math.abs(screenshotSelectionState.currentY - screenshotSelectionState.startY);
  return { left, top, width, height };
}

async function recognizeScreenshotSelection(rect: {
  left: number;
  top: number;
  width: number;
  height: number;
}): Promise<void> {
  screenshotOverlay.classList.remove("is-selecting", "is-error");
  screenshotStatus.textContent = "正在截取所选区域";

  try {
    screenshotOverlay.classList.add("is-capturing-screen");
    await waitForNextPaint();
    const screenshotResponse = (await chrome.runtime.sendMessage({
      type: "yunai:captureScreenshotExplore",
      payload: { selectionRect: rect }
    } satisfies RuntimeMessage)) as {
      ok: boolean;
      imageDataUrl?: string;
      error?: string;
    };

    screenshotOverlay.classList.remove("is-capturing-screen");

    if (!screenshotResponse.ok || !screenshotResponse.imageDataUrl) {
      throw new Error(screenshotResponse.error ?? "截图失败，请稍后重试。");
    }

    const imageDataUrl = await cropScreenshotSelection(screenshotResponse.imageDataUrl, rect);
    screenshotStatus.textContent = "正在本地识别文字";
    const response = (await chrome.runtime.sendMessage({
      type: "yunai:ocrScreenshotSelection",
      payload: { imageDataUrl }
    } satisfies RuntimeMessage)) as {
      ok: boolean;
      text?: string;
      error?: string;
    };

    if (!response.ok) {
      throw new Error(response.error ?? "截图识别失败。");
    }

    const text = response.text?.trim() ?? "";
    if (!text) {
      throw new Error("未识别到截图文字。");
    }

    screenshotStatus.textContent = `已识别 ${text.length} 字，正在整理内容`;
    hideScreenshotOverlay();
    openAssistantFromMessage("explore", "shortcut", text, "explain");
  } catch (error) {
    screenshotOverlay.classList.remove("is-capturing-screen");
    screenshotOverlay.classList.add("is-error");
    screenshotSelectionRect.classList.remove("is-visible");
    screenshotStatus.textContent = error instanceof Error ? error.message : "截图识别失败。";
    window.setTimeout(() => {
      if (screenshotOverlay.classList.contains("is-error")) {
        screenshotOverlay.classList.remove("is-error");
        screenshotOverlay.classList.add("is-selecting");
        screenshotStatus.textContent = "拖拽选择需要识别的区域";
      }
    }, 2600);
  }
}

async function cropScreenshotSelection(imageDataUrl: string, rect: {
  left: number;
  top: number;
  width: number;
  height: number;
}): Promise<string> {
  const image = await loadImage(imageDataUrl);
  const scaleX = image.naturalWidth / window.innerWidth;
  const scaleY = image.naturalHeight / window.innerHeight;
  const sx = clamp(rect.left * scaleX, 0, image.naturalWidth);
  const sy = clamp(rect.top * scaleY, 0, image.naturalHeight);
  const sw = clamp(rect.width * scaleX, 1, image.naturalWidth - sx);
  const sh = clamp(rect.height * scaleY, 1, image.naturalHeight - sy);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(sw);
  canvas.height = Math.round(sh);
  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("无法创建截图裁剪画布。");
  }

  context.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}

async function loadImage(imageDataUrl: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = imageDataUrl;
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("截图加载失败。"));
  });
  return image;
}

async function waitForNextPaint(): Promise<void> {
  await new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve());
    });
  });
}

function setAssistantView(view: AssistantView): void {
  assistantView = view;
  const showSelectionActions = view === "selectionActions";
  const showQuickHome = view === "quickHome";
  const showResult = view === "result";

  panel.classList.toggle("is-selection-actions-view", showSelectionActions);
  panel.classList.toggle("is-quick-home-view", showQuickHome);
  panel.classList.toggle("is-result-view", showResult);
  headerNewChatButton.classList.toggle("is-visible", showResult);
  selectionActionBox.style.display = showSelectionActions ? "grid" : "none";
  quickHome.classList.toggle("is-visible", showQuickHome);
  resultBox.classList.toggle("is-visible", showResult);
  shadow.querySelector<HTMLElement>(".yunai-footer")?.classList.toggle("is-visible", showResult || (showSelectionActions && activeAction === "custom"));
  questionInput.placeholder = showSelectionActions && activeAction === "custom" ? "针对所选文字输入问题，Enter 发送" : "有什么问题尽管问我";
  if (!showQuickHome) {
    setQuickHomeMessage("");
  }
  scheduleFloatingPanelClamp();
}

function setQuickHomeMessage(message: string): void {
  quickMessage.textContent = message;
  quickMessage.classList.toggle("is-visible", Boolean(message));
}

function updatePanelMode(): void {
  panel.classList.toggle("is-floating", settings.windowMode === "floating");
  panel.classList.toggle("is-side", settings.windowMode === "side");
}

function positionFloatingPanel(triggerSource: TriggerSource): void {
  const width = Math.min(560, window.innerWidth - 32);
  const height = Math.min(620, window.innerHeight - 32);

  if (triggerSource === "shortcut" || triggerSource === "toolbar") {
    positionPanel(
      Math.round((window.innerWidth - width) / 2),
      Math.round((window.innerHeight - height) / 2)
    );
    return;
  }

  if (triggerSource === "selection") {
    positionPanelNearSelection(width, height);
    return;
  }

  positionPanelNearFloatingButton(width, height);
}

function positionPanelNearFloatingButton(width: number, height: number): void {
  const sourceRect =
    floatingButton.getBoundingClientRect();
  const preferredLeft =
    settings.floatingIconPosition.side === "right"
      ? sourceRect.left - width - 12
      : sourceRect.right + 12;
  const fallbackLeft = sourceRect.left;
  const left = clamp(
    preferredLeft >= 16 && preferredLeft + width <= window.innerWidth - 16
      ? preferredLeft
      : fallbackLeft,
    16,
    window.innerWidth - width - 16
  );
  const top = clamp(sourceRect.top, 16, window.innerHeight - height - 16);

  positionPanel(left, top);
}

function positionPanelNearSelection(width: number, height: number): void {
  const anchorRect = latestSelectionRect ?? selectionButton.getBoundingClientRect();
  const margin = 16;
  const gap = 14;
  const candidates = [
    {
      left: anchorRect.right + gap,
      top: clamp(anchorRect.top, margin, window.innerHeight - height - margin)
    },
    {
      left: anchorRect.left - width - gap,
      top: clamp(anchorRect.top, margin, window.innerHeight - height - margin)
    },
    {
      left: clamp(anchorRect.left, margin, window.innerWidth - width - margin),
      top: anchorRect.bottom + gap
    },
    {
      left: clamp(anchorRect.left, margin, window.innerWidth - width - margin),
      top: anchorRect.top - height - gap
    }
  ];
  const fittedCandidate =
    candidates.find(
      (candidate) =>
        isPanelCandidateVisible(candidate.left, candidate.top, width, height, margin) &&
        !rectsOverlap(candidate, { width, height }, anchorRect)
    ) ??
    candidates.find((candidate) => isPanelCandidateVisible(candidate.left, candidate.top, width, height, margin)) ??
    candidates.find((candidate) => !rectsOverlap(candidate, { width, height }, anchorRect)) ??
    candidates[0];

  positionPanel(
    clamp(fittedCandidate.left, margin, window.innerWidth - width - margin),
    clamp(fittedCandidate.top, margin, window.innerHeight - height - margin)
  );
}

function isPanelCandidateVisible(
  left: number,
  top: number,
  width: number,
  height: number,
  margin: number
): boolean {
  return (
    left >= margin &&
    top >= margin &&
    left + width <= window.innerWidth - margin &&
    top + height <= window.innerHeight - margin
  );
}

function rectsOverlap(
  candidate: { left: number; top: number },
  size: { width: number; height: number },
  rect: DOMRect
): boolean {
  const padding = 8;
  return !(
    candidate.left + size.width < rect.left - padding ||
    candidate.left > rect.right + padding ||
    candidate.top + size.height < rect.top - padding ||
    candidate.top > rect.bottom + padding
  );
}

function positionPanel(left: number, top: number): void {
  panel.style.left = `${left}px`;
  panel.style.top = `${top}px`;
  panel.style.right = "";
  scheduleFloatingPanelClamp();
}

function scheduleFloatingPanelClamp(): void {
  if (settings.windowMode !== "floating" || !panel.classList.contains("is-open")) {
    return;
  }

  if (panelClampRaf) {
    return;
  }

  panelClampRaf = window.requestAnimationFrame(() => {
    panelClampRaf = 0;
    clampFloatingPanelToViewport();
  });
}

function clampFloatingPanelToViewport(): void {
  if (settings.windowMode !== "floating" || !panel.classList.contains("is-open")) {
    return;
  }

  const rect = panel.getBoundingClientRect();
  if (!rect.width || !rect.height) {
    return;
  }

  const margin = getFloatingPanelMargin();
  const maxLeft = Math.max(margin, window.innerWidth - rect.width - margin);
  const maxTop = Math.max(margin, window.innerHeight - rect.height - margin);
  const nextLeft = clamp(rect.left, margin, maxLeft);
  const nextTop = clamp(rect.top, margin, maxTop);

  if (Math.abs(nextLeft - rect.left) > 0.5) {
    panel.style.left = `${nextLeft}px`;
  }
  if (Math.abs(nextTop - rect.top) > 0.5) {
    panel.style.top = `${nextTop}px`;
  }
}

function getFloatingPanelMargin(): number {
  return window.innerWidth <= 520 || window.innerHeight <= 640 ? 6 : 12;
}

function closePanel(): void {
  if (!panelMounted) return;
  panelGeneration++;
  panel.querySelector<HTMLDialogElement>("dialog[open]")?.close();
  cancelPanelDrag();
  hideSkillMentionMenu(quickSkillMentionState);
  hideSkillMentionMenu(followUpSkillMentionState);
  panel.classList.remove("is-open");
  if (loading) {
    stopActiveStream();
    if (loading) finishStoppedStream("已关闭对话，DSH 停止状态请在网关核对。");
  }
  saveHistoryNow();
  activeStreamPort?.disconnect();
  activeStreamPort = null;
  setLoadingState(false);
  if (focusBeforePanel instanceof HTMLElement) {
    focusBeforePanel.focus({ preventScroll: true });
  }
  focusBeforePanel = null;
}

async function runQuickHomeSummary(): Promise<void> {
  if (loading) {
    return;
  }

  workingText = await collectPageText();
  if (!workingText) {
    setQuickHomeMessage(EMPTY_PAGE_TEXT_MESSAGE);
    quickQuestionInput.focus();
    return;
  }

  // A full-page summary always starts from the page itself, not from a prior turn.
  resetConversation();
  contextLabel.textContent = `当前网页 · ${workingText.length} 字`;
  contextPrivacy.textContent = "按需读取";
  quickHomeContextText = "";
  activeContextFiles = [];
  selectedText = "";
  await runAction("summarize", "floatingButton");
}

function startNewQuickHomeConversation(): void {
  if (loading) {
    return;
  }

  selectedText = "";
  workingText = "";
  quickHomeContextText = "";
  activeContextFiles = [];
  resetConversation();
  selectionBox.textContent = "";
  selectionBox.classList.remove("has-files");
  selectionBox.classList.add("is-empty");
  contextLabel.textContent = "全新对话";
  contextPrivacy.textContent = "不读取网页";
  setQuickHomeMessage("");
  quickQuestionInput.focus();
}

async function askQuickHomeQuestion(): Promise<void> {
  const question = quickQuestionInput.value.trim();
  if (!question) {
    quickQuestionInput.focus();
    return;
  }

  await submitInitialQuestion(question, "floatingButton", quickHomeContextText);
}

async function startQuickScreenExplain(): Promise<void> {
  if (loading) {
    return;
  }

  closePanel();
  await chrome.runtime
    .sendMessage({ type: "yunai:captureScreenshotExplore" } satisfies RuntimeMessage)
    .catch(() => undefined);
}

async function openShortcutSettings(): Promise<void> {
  const targetUrl = "chrome://extensions/shortcuts";
  await chrome.runtime.sendMessage({ type: "yunai:openShortcutSettings" } satisfies RuntimeMessage).catch(() => {
    window.open(targetUrl, "_blank", "noopener,noreferrer");
  });
}

async function runAction(action: SelectionAction, triggerSource: TriggerSource, userQuestion?: string): Promise<void> {
  if (loading) {
    return;
  }

  if (!workingText.trim()) {
    workingText = selectedText.trim() || (await collectPageText());
  }

  activeAction = action;
  activeStreamStartedAt = Date.now();
  pendingStreamText = "";
  pendingSuccessfulStream = false;
  if (streamRenderTimer) {
    window.clearTimeout(streamRenderTimer);
    streamRenderTimer = 0;
  }
  if (!baseConversationText) {
    baseConversationText = workingText;
  }
  const assistantMessage = appendConversationMessage({
    role: "assistant",
    content: "",
    action,
    triggerSource,
    status: "streaming",
    sourceText: workingText,
    sourceFiles: activeContextFiles.length && !(triggerSource === "followUp" && settings.serviceMode === "dsh") ? [...activeContextFiles] : undefined,
    userQuestion
  });
  activeAssistantMessageId = assistantMessage.id;
  setAssistantView("result");
  updateActiveAction(action);
  resultBox.classList.remove("yunai-error");
  resultBox.classList.remove("is-stopped");
  resultBox.dataset.stopped = "";
  setLoadingState(true);

  activeStreamPort?.disconnect();
  activeStreamUsesDsh = settings.serviceMode === "dsh";
  try {
    const port = chrome.runtime.connect({ name: "yunai:streamAction" });
    activeStreamPort = port;
    activeStreamPort.onMessage.addListener((message: AIStreamPortMessage) => {
      if (activeStreamPort === port) handleStreamMessage(message, triggerSource);
    });
    activeStreamPort.onDisconnect.addListener(() => {
      if (activeStreamPort !== port) return;
      activeStreamPort = null;
      if (loading && !pendingSuccessfulStream) handleStreamMessage({ type: "error", error: "连接中断，请刷新网页后重试。" }, triggerSource);
    });

    const request: AIStreamRequestMessage = {
      action,
      selectedText: workingText,
      userQuestion,
      demoMode: settings.demoMode,
      dshSessionId: dshSessionId || undefined,
      promptContext: { title: document.title, domain: location.hostname, source: contextLabel.textContent ?? "" }
    };
    requestSummary.textContent = `本次服务：${getSelectedServiceLabel(settings)}。${describeAssistantContext(workingText, triggerSource === "followUp" && settings.serviceMode === "dsh" ? [] : activeContextFiles)}`;
    port.postMessage(request);
  } catch {
    handleStreamMessage({ type: "error", error: "扩展连接已失效，请刷新网页后重试。" }, triggerSource);
  }
}

function handleStreamMessage(
  message: AIStreamPortMessage,
  triggerSource: TriggerSource
): void {
  if (message.type === "heartbeat") return;
  if (message.type === "status") {
    resultBox.dataset.loading = message.status;
    return;
  }
  if (message.type === "start") {
    resultBox.dataset.loading = "";
    if (message.executionLabel) requestSummary.textContent = `执行通道：${message.executionLabel}。${describeAssistantContext(workingText, triggerSource === "followUp" && settings.serviceMode === "dsh" ? [] : activeContextFiles)}`;
    return;
  }

  if (message.type === "chunk") {
    if (resultBox.dataset.loading === "正在生成回复…" || resultBox.dataset.loading === "信息已提交，正在继续处理…") {
      resultBox.dataset.loading = "";
    }
    const currentMessage = conversationMessages.find((item) => item.id === activeAssistantMessageId);
    const isFirstChunk = !currentMessage?.content && !pendingStreamText;
    pendingStreamText += message.content;
    if (isFirstChunk) {
      flushPendingStreamText(true);
    } else {
      scheduleStreamRender();
    }
    return;
  }

  if (message.type === "replace") {
    if (streamRenderTimer) {
      window.clearTimeout(streamRenderTimer);
      streamRenderTimer = 0;
    }
    pendingStreamText = "";
    updateConversationMessage(activeAssistantMessageId, (item) => ({
      ...item,
      content: message.content
    }));
    return;
  }

  if (message.type === "session") {
    dshSessionId = message.sessionId;
    return;
  }

  if (message.type === "tool") {
    resultBox.dataset.loading = message.tool.status === "call" ? "工具执行中…" : "正在生成回复…";
    flushPendingStreamText();
    updateConversationMessage(activeAssistantMessageId, item => ({
      ...item, toolEvents: mergeToolEvent(item.toolEvents ?? [], message.tool)
    }));
    return;
  }

  if (message.type === "question" || message.type === "interaction" || message.type === "approval") {
    const isApproval = message.type === "approval";
    resultBox.dataset.loading = isApproval ? "等待操作授权…" : "等待补充信息…";
    flushPendingStreamText();
    updateConversationMessage(activeAssistantMessageId, (item) => ({
      ...item,
      dshQuestions: mergeDshInteractionBatch(item.dshQuestions ?? [], message.batch)
    }));
    return;
  }

  if (message.type === "questionDone") {
    resultBox.dataset.loading = "信息已提交，正在继续处理…";
    updateConversationMessage(activeAssistantMessageId, (item) => ({
      ...item,
      dshQuestions: (item.dshQuestions ?? []).map((batch) =>
        batch.callId === message.callId ? { ...batch, submitted: true } : batch
      )
    }));
    return;
  }

  if (message.type === "thinkingDone") {
    flushPendingStreamText();
    const durationMs = activeStreamStartedAt ? Date.now() - activeStreamStartedAt : 0;
    updateConversationMessage(activeAssistantMessageId, (item) => ({
      ...item,
      thinkingDurationMs: durationMs
    }));
    return;
  }

  if (message.type === "done") {
    if (settings.serviceMode === "internal" && (pendingStreamText || streamRenderTimer)) {
      pendingSuccessfulStream = true;
      scheduleStreamRender();
      return;
    }
    flushPendingStreamText(true);
    finishSuccessfulStream();
    return;
  }

  if (message.type === "stopped") {
    flushPendingStreamText(true);
    finishStoppedStream(message.reason);
    return;
  }

  setLoadingState(false);
  flushPendingStreamText(true);
  pendingSuccessfulStream = false;
  activeStreamPort?.disconnect();
  activeStreamPort = null;
  resultBox.classList.add("yunai-error");
  updateConversationMessage(activeAssistantMessageId, (item) => ({
    ...item,
    content: appendStreamFailure(item.content, message.error),
    status: "error"
  }));
  saveHistoryNow();
}

function finishSuccessfulStream(): void {
  pendingSuccessfulStream = false;
  setLoadingState(false);
  activeStreamPort?.disconnect();
  activeStreamPort = null;
  const processDurationMs = activeStreamStartedAt > 0 ? Date.now() - activeStreamStartedAt : undefined;
  const doneMessage = updateConversationMessage(activeAssistantMessageId, (item) => ({
    ...item,
    status: "done",
    ...(processDurationMs === undefined ? {} : { processDurationMs })
  }));
  saveHistoryNow();
  if (doneMessage) {
    void chrome.runtime
      .sendMessage({
        type: "yunai:saveRecentTask",
        payload: {
          action: doneMessage.action,
          title: document.title.trim() || location.hostname || "当前页面",
          sourceText: doneMessage.sourceText
        }
      } satisfies RuntimeMessage)
      .catch(() => undefined);
  }
}

function setLoadingState(nextLoading: boolean): void {
  loading = nextLoading;
  resultBox.classList.toggle("is-loading", nextLoading);
  resultBox.dataset.loading = "";
  askButton.innerHTML = getUiIcon(nextLoading ? "stop" : "send");
  askButton.title = nextLoading ? "停止" : "发送";
  askButton.setAttribute("aria-label", nextLoading ? "停止" : "发送");
  askButton.classList.toggle("is-stopping", nextLoading);
  askButton.disabled = false;
  questionInput.disabled = nextLoading;
  quickQuestionInput.disabled = nextLoading;
  quickSubmitButton.disabled = nextLoading;
  quickNewChatButton.disabled = nextLoading;
  quickSummarizeButton.disabled = nextLoading;
  quickScreenButton.disabled = nextLoading;
  shortcutSettingsButton.disabled = nextLoading;
  shadow.querySelectorAll<HTMLButtonElement>(".yunai-action").forEach((button) => {
    button.disabled = nextLoading;
  });
}

function stopActiveStream(): void {
  if (!loading) {
    return;
  }

  if (activeStreamUsesDsh && activeStreamPort) {
    resultBox.dataset.loading = "正在请求 DSH 停止任务…";
    askButton.disabled = true;
    try { activeStreamPort.postMessage({ type: "stop" }); }
    catch { finishStoppedStream("连接已断开，请到 DSH 核对任务状态。"); }
    return;
  }
  activeStreamPort?.disconnect();
  activeStreamPort = null;
  finishStoppedStream();
}

function finishStoppedStream(reason = "已停止生成"): void {
  pendingSuccessfulStream = false;
  flushPendingStreamText(true);
  setLoadingState(false);
  resultBox.classList.remove("yunai-error");
  resultBox.classList.add("is-stopped");
  resultBox.dataset.stopped = reason;
  const processDurationMs = activeStreamStartedAt > 0 ? Date.now() - activeStreamStartedAt : undefined;
  updateConversationMessage(activeAssistantMessageId, (item) => ({
    ...item,
    content: item.content.trim() ? item.content : "",
    status: "stopped",
    ...(processDurationMs === undefined ? {} : { processDurationMs }),
    stopReason: reason
  }));
  saveHistoryNow();
}

function updateActiveAction(action: SelectionAction): void {
  const buttons = shadow.querySelectorAll<HTMLButtonElement>(".yunai-action");
  buttons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.action === action);
  });
}

function archiveDshSession(sessionId: string): void {
  if (!sessionId || settings.serviceMode !== "dsh" || !settings.dshService.archivePrevious) return;
  void chrome.runtime.sendMessage({
    type: "yunai:dshArchive",
    payload: { sessionId, archived: true }
  } satisfies RuntimeMessage).then(result => { if (!result?.ok) throw new Error(); }).catch(() => showHistoryNotice("上一段 DSH 会话归档失败，请在 DSH 中核对。", true));
}

function resetConversation(archive = true): void {
  saveHistoryNow();
  if (archive) archiveDshSession(dshSessionId);
  historySession = null;
  conversationMessages = [];
  assistantProcessOpen.clear();
  activeAssistantMessageId = "";
  baseConversationText = "";
  dshSessionId = "";
  if (panelMounted) renderConversation();
}

function appendConversationMessage(input: Omit<ConversationMessage, "id" | "createdAt">): ConversationMessage {
  const message: ConversationMessage = {
    id: createMessageId(input.role),
    ...(input.role === "assistant" && input.status !== "streaming" ? { completedAt: Date.now() } : {}),
    createdAt: Date.now(),
    ...input
  };
  if (!historySession) {
    historySession = {
      id: createMessageId("chat"),
      createdAt: message.createdAt,
      revision: 0,
      title: deriveConversationTitle([message]),
      queue: Promise.resolve()
    };
  }
  conversationMessages.push(message);
  appendRenderedMessage(message);
  if (message.role === "user") saveHistoryNow();
  else scheduleHistorySave();
  return message;
}

function updateConversationMessage(
  id: string,
  updater: (message: ConversationMessage) => ConversationMessage,
  shouldRender = true
): ConversationMessage | null {
  let updated: ConversationMessage | null = null;
  const index = conversationMessages.findIndex((message) => message.id === id);
  if (index >= 0) {
    updated = updater(conversationMessages[index]);
    if (updated.role === "assistant" && conversationMessages[index].status === "streaming" && updated.status !== "streaming") updated.completedAt = Date.now();
    conversationMessages[index] = updated;
  }
  if (shouldRender) {
    renderSingleConversationMessage(id);
  }
  if (updated) scheduleHistorySave();
  return updated;
}

function scheduleHistorySave(): void {
  if (!historySession || !conversationMessages.length || historySaveTimer) return;
  historySaveTimer = window.setTimeout(() => {
    historySaveTimer = 0;
    saveHistoryNow();
  }, 1500);
}

function saveHistoryNow(): void {
  if (historySaveTimer) {
    window.clearTimeout(historySaveTimer);
    historySaveTimer = 0;
  }
  const session = historySession;
  if (!session || !conversationMessages.length) return;
  const record: ConversationRecord = {
    id: session.id,
    revision: session.revision,
    createdAt: session.createdAt,
    updatedAt: Date.now(),
    title: session.title,
    baseConversationText,
    dshSessionId: dshSessionId || undefined,
    contextLabel: contextLabel.textContent ?? "",
    contextPrivacy: contextPrivacy.textContent ?? "",
    messages: conversationMessages.map((message) => ({
      ...message,
      sourceFiles: message.sourceFiles?.map((file) => ({ ...file }))
    }))
  };
  enqueueHistorySave(session, record);
}

function enqueueHistorySave(session: HistorySession, record: ConversationRecord): void {
  session.queue = session.queue.then(async () => {
    const response = await chrome.runtime.sendMessage({
      type: "yunai:saveConversation",
      payload: { record: { ...record, id: session.id, title: session.title, createdAt: session.createdAt }, expectedRevision: session.revision }
    } satisfies RuntimeMessage) as { ok?: boolean; result?: SaveConversationResult; error?: string };
    if (!response.ok || !response.result) throw new Error(response.error ?? "保存历史对话失败。");
    session.id = response.result.id;
    session.revision = response.result.revision;
    if (response.result.forked) {
      session.createdAt = Date.now();
      session.title = `${session.title}（续聊）`;
      if (historySession === session) showHistoryNotice("另一标签页更新了此对话；当前内容已另存为续聊。");
    } else if (historySession === session && historyNotice.classList.contains("is-error")) {
      hideHistoryNotice();
    }
    if (failedHistorySave?.session === session) failedHistorySave = null;
  }).catch((error: unknown) => {
    failedHistorySave = { session, record };
    if (historySession === session) showHistoryNotice("历史保存失败，请重试。", true, error instanceof Error ? error.message : "");
  });
}

function retryFailedHistorySave(): void {
  if (!failedHistorySave) return;
  const { session, record } = failedHistorySave;
  if (historySession === session) saveHistoryNow();
  else enqueueHistorySave(session, record);
}

function showHistoryNotice(message: string, error = false, detail = ""): void {
  historyNotice.classList.add("is-visible");
  historyNotice.classList.toggle("is-error", error);
  historyNoticeText.textContent = message;
  historyNotice.title = detail;
}

function hideHistoryNotice(): void {
  historyNotice.classList.remove("is-visible", "is-error");
  historyNoticeText.textContent = "";
  historyNotice.title = "";
}

function renderConversation(): void {
  resultBox.replaceChildren(...conversationMessages.map((message) => renderConversationMessage(message)));
  resultBox.classList.toggle("is-empty", conversationMessages.length === 0);
  if (shouldAutoScroll) {
    resultBox.scrollTop = resultBox.scrollHeight;
    scrollLatestButton.classList.remove("is-visible");
  }
  scheduleFloatingPanelClamp();
}

function appendRenderedMessage(message: ConversationMessage): void {
  resultBox.append(renderConversationMessage(message));
  resultBox.classList.remove("is-empty");
  if (shouldAutoScroll) {
    resultBox.scrollTop = resultBox.scrollHeight;
    scrollLatestButton.classList.remove("is-visible");
  }
  scheduleFloatingPanelClamp();
}

function scheduleStreamRender(): void {
  if (streamRenderTimer) {
    return;
  }
  const message = conversationMessages.find((item) => item.id === activeAssistantMessageId);
  const delay = (message?.content.length ?? 0) > 4000 ? 120 : 32;
  streamRenderTimer = window.setTimeout(() => {
    streamRenderTimer = 0;
    flushPendingStreamText();
  }, delay);
}

function flushPendingStreamText(force = false): void {
  if (streamRenderTimer) {
    window.clearTimeout(streamRenderTimer);
    streamRenderTimer = 0;
  }
  if (!pendingStreamText) {
    return;
  }
  const messageLength = conversationMessages.find((item) => item.id === activeAssistantMessageId)?.content.length ?? 0;
  const chunk = settings.serviceMode === "internal" && !force
    ? takeUnicodePrefix(pendingStreamText, messageLength > 4000 ? 384 : 96)
    : pendingStreamText;
  pendingStreamText = pendingStreamText.slice(chunk.length);
  updateConversationMessage(activeAssistantMessageId, (item) => ({
    ...item,
    content: `${item.content}${chunk}`
  }), false);
  renderSingleConversationMessage(activeAssistantMessageId);

  if (pendingStreamText) {
    scheduleStreamRender();
    return;
  }

  if (pendingSuccessfulStream) {
    finishSuccessfulStream();
  }
}

function renderSingleConversationMessage(id: string): void {
  const message = conversationMessages.find((item) => item.id === id);
  const existing = resultBox.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(id)}"]`);
  if (!message || !existing) {
    renderConversation();
    return;
  }
  updateMessageView(existing, message);
  if (shouldAutoScroll) {
    resultBox.scrollTop = resultBox.scrollHeight;
  }
  scheduleFloatingPanelClamp();
}

function renderConversationMessage(message: ConversationMessage): HTMLElement {
  const row = document.createElement("article");
  row.className = `yunai-message ${message.role}`;
  row.dataset.messageId = message.id;

  row.setAttribute("aria-label", message.role === "user" ? "我的消息" : "芋艿回复");

  const main = document.createElement("div");
  main.className = "yunai-message-main";

  for (const name of ["process-slot", "message-content", "questions-slot", "source-slot", "actions-slot"]) {
    const element = document.createElement("div");
    element.className = "yunai-" + name;
    main.append(element);
  }
  main.append(document.createElement("time"));
  row.append(main);
  updateMessageView(row, message);
  return row;
}

function updateMessageView(row: HTMLElement, message: ConversationMessage): void {
  const main = row.firstElementChild!;
  const [process, body, questions, source, actions, time] = Array.from(main.children) as HTMLElement[];
  const previous = renderedMessages.get(row);
  renderedMessages.set(row, message);
  if (message.role === "assistant") {
    if (!previous || previous.status !== message.status || previous.toolEvents !== message.toolEvents || previous.dshQuestions !== message.dshQuestions || previous.thinkingDurationMs !== message.thinkingDurationMs) {
      const details = renderDshProcess(message, assistantProcessOpen);
      const old = process.querySelector("details");
      if (details && old && previous?.status === message.status) details.open = old.open;
      process.replaceChildren(...(details ? [details] : []));
      if (!details && message.thinkingDurationMs !== undefined) {
        const note = document.createElement("div");
        note.className = "yunai-thinking-note";
        note.textContent = `首次响应耗时 ${formatDurationSeconds(message.thinkingDurationMs)} 秒`;
        process.append(note);
      }
    }
    if (previous?.dshQuestions !== message.dshQuestions) {
      const cards = new Map(Array.from(questions.children, node => [(node as HTMLElement).dataset.callId, node]));
      for (const batch of message.dshQuestions ?? []) {
        const old = cards.get(batch.callId);
        if (old && previous?.dshQuestions?.find(item => item.callId === batch.callId) === batch) continue;
        const card = renderDshQuestions([batch], message.id);
        card.dataset.callId = batch.callId;
        if (old) old.replaceWith(card); else questions.append(card);
      }
    }
    if (!previous || previous.content !== message.content || previous.status !== message.status ||
        Boolean(previous.toolEvents?.length || previous.dshQuestions?.length) !== Boolean(message.toolEvents?.length || message.dshQuestions?.length)) {
      renderAssistantContent(body, message);
    }
    if (message.content && !source.hasChildNodes()) renderSource(source, message);
    if (message.status !== "streaming" && message.kind !== "skill" && (!previous || previous.status !== message.status || previous.rating !== message.rating)) {
      actions.replaceChildren(renderReplyActions(message));
    }
  } else body.textContent = message.content;
  const stamp = messageTimestamp(message);
  time.hidden = !stamp;
  if (stamp) {
    time.setAttribute("datetime", stamp.iso);
    time.textContent = stamp.label;
  }
}

function renderDshQuestions(batches: DshQuestionState[], messageId: string): HTMLElement {
  return renderDshInteractionCards(batches, {
    messageId,
    currentSessionId: () => dshSessionId,
    renderMarkdown,
    autoResizeTextarea,
    sendMessage: (message) => chrome.runtime.sendMessage(message),
    onAnswered: (callId, patch) => {
      updateConversationMessage(messageId, (item) => ({
        ...item,
        dshQuestions: (item.dshQuestions ?? []).map((entry) =>
          entry.callId === callId ? { ...entry, submitted: true, ...patch } : entry
        )
      }));
    }
  });
}

function renderAssistantContent(container: HTMLElement, message: ConversationMessage): void {
  if (message.status === "streaming" && !message.content.trim() && !message.toolEvents?.length && !message.dshQuestions?.length) {
    if (container.classList.contains("is-loading")) return;
    container.replaceChildren();
    container.classList.add("is-loading");
    container.setAttribute("role", "status");
    const label = document.createElement("span");
    label.textContent = "正在思考";
    const dots = document.createElement("span");
    dots.className = "yunai-loading-dots";
    dots.setAttribute("aria-hidden", "true");
    dots.append(document.createElement("span"), document.createElement("span"), document.createElement("span"));
    container.append(label, dots);
    return;
  }

  container.classList.remove("is-loading");
  container.removeAttribute("role");
  if (!message.content.trim()) {
    container.replaceChildren();
    return;
  }

  if (message.status === "error" || message.status === "stopped") {
    container.textContent = message.content;
    if (message.status === "stopped" && message.stopReason) {
      const note = document.createElement("p");
      note.textContent = message.stopReason;
      container.append(note);
    }
    return;
  }

  updateMarkdown(container, message.content);
}

function renderSource(container: HTMLElement, message: ConversationMessage): void {
  const sourcePresentation = resolveAssistantSourcePresentation(message.sourceText, message.sourceFiles);
  if (sourcePresentation.kind === "files") {
    const tags = document.createElement("div");
    tags.className = "yunai-source-tags";
    for (const fileName of sourcePresentation.names) {
      const tag = document.createElement("span");
      tag.className = "yunai-source-tag";
      tag.title = fileName;
      tag.textContent = fileName;
      tags.append(tag);
    }
    container.append(tags);
  } else if (sourcePresentation.kind === "text") {
    const sourceCard = document.createElement("details");
    sourceCard.className = "yunai-source-card";
    const summary = document.createElement("summary");
    summary.textContent = `查看本次来源 · ${message.sourceText.length} 字`;
    const source = document.createElement("pre");
    source.textContent = sourcePresentation.text;
    sourceCard.append(summary, source);
    container.append(sourceCard);
  }
}

function renderSelectedContext(text: string, files: AssistantContextFile[]): void {
  selectionBox.replaceChildren();
  selectionBox.classList.toggle("has-files", files.length > 0);
  if (!files.length) {
    const preview = document.createElement("span");
    preview.className = "yunai-selection-text";
    preview.textContent = text;
    selectionBox.append(preview);
    const normalizedText = normalizeSelection(text);
    if (normalizedText !== text && text.trim() && selectedText.trim() && !conversationMessages.length) {
      const tidy = document.createElement("button");
      tidy.type = "button";
      tidy.className = "yunai-selection-tidy";
      tidy.textContent = "整理空格与换行";
      tidy.title = "合并多余空格与段内换行；确认预览后再发送，可恢复原文。";
      let normalized = false;
      tidy.onclick = () => {
        if (loading) return;
        normalized = !normalized;
        workingText = normalized ? normalizedText : text;
        selectedText = workingText;
        contextLabel.textContent = `已选文字 · ${workingText.length} 字`;
        preview.textContent = workingText;
        tidy.textContent = normalized ? "恢复原文" : "整理空格与换行";
        requestSummary.textContent = `本次服务：${getSelectedServiceLabel(settings)}。${describeAssistantContext(workingText)}`;
      };
      selectionBox.append(tidy);
    }
    return;
  }
  for (const file of files) {
    const card = document.createElement("div");
    card.className = "yunai-context-file";
    const icon = document.createElement("span");
    icon.className = "yunai-context-file-icon";
    icon.textContent = file.extension?.replace(/^\./u, "").slice(0, 4).toUpperCase() || "FILE";
    const copy = document.createElement("span");
    copy.className = "yunai-context-file-copy";
    const name = document.createElement("strong");
    name.textContent = file.name;
    name.title = file.name;
    const type = document.createElement("small");
    type.textContent = file.extension?.replace(/^\./u, "").toUpperCase() || "文件";
    copy.append(name, type);
    card.append(icon, copy);
    selectionBox.append(card);
  }
}

function renderReplyActions(message: ConversationMessage): HTMLElement {
  const actions = document.createElement("div");
  actions.className = "yunai-reply-actions";
  const items: Array<{ action: string; title: string; active?: boolean }> = [
    { action: "copy", title: "复制" },
    { action: "refresh", title: "刷新" },
    { action: "like", title: "好评", active: message.rating === "like" },
    { action: "dislike", title: "差评", active: message.rating === "dislike" }
  ];

  for (const item of items) {
    const button = document.createElement("button");
    button.className = `yunai-reply-action${item.active ? " is-active" : ""}`;
    button.type = "button";
    button.title = item.title;
    button.setAttribute("aria-label", item.title);
    if (item.action === "like" || item.action === "dislike") {
      button.setAttribute("aria-pressed", String(Boolean(item.active)));
    }
    button.dataset.replyAction = item.action;
    button.dataset.messageId = message.id;
    button.innerHTML = getReplyActionIcon(item.action);
    actions.append(button);
  }

  return actions;
}

async function handleResultActionClick(event: MouseEvent): Promise<void> {
  const codeButton = (event.target as Element | null)?.closest<HTMLButtonElement>("[data-code-copy]");
  if (codeButton) {
    await copyCodeBlock(codeButton);
    return;
  }
  const button = (event.target as Element | null)?.closest<HTMLButtonElement>("[data-reply-action]");
  if (!button) {
    return;
  }

  const messageId = button.dataset.messageId ?? "";
  const action = button.dataset.replyAction ?? "";
  const message = conversationMessages.find((item) => item.id === messageId);
  if (!message || message.role !== "assistant") {
    return;
  }

  if (action === "copy") {
    await copyReplyMessage(message, button);
    return;
  }

  if (action === "refresh") {
    await refreshReplyMessage(message);
    return;
  }

  if (action === "like") {
    rateReply(message, action);
  }

  if (action === "dislike") {
    rateReply(message, action);
  }
}

async function copyCodeBlock(button: HTMLButtonElement): Promise<void> {
  const block = button.closest<HTMLElement>(".yunai-code-block");
  const code = block?.querySelector("pre code")?.textContent;
  if (code === undefined || code === null || button.disabled) return;

  button.disabled = true;
  const result = await copyText(code);
  button.disabled = false;
  button.classList.remove("is-copied", "is-failed");
  button.classList.add(result.ok ? "is-copied" : "is-failed");
  const label = result.ok ? "已复制" : "复制失败";
  button.querySelector("span")!.textContent = label;
  button.title = label;
  button.setAttribute("aria-label", label);
  window.setTimeout(() => {
    button.classList.remove("is-copied", "is-failed");
    button.querySelector("span")!.textContent = "复制";
    button.title = "复制代码";
    button.setAttribute("aria-label", "复制代码");
  }, 1800);
}

async function copyReplyMessage(message: ConversationMessage, button: HTMLButtonElement): Promise<void> {
  const text = message.content.trim();
  if (!text) {
    return;
  }

  const result = await copyText(text);
  button.classList.remove("is-copied", "is-failed");
  button.classList.add(result.ok ? "is-copied" : "is-failed");
  const statusLabel = result.ok ? "已复制" : "复制失败";
  button.title = statusLabel;
  button.setAttribute("aria-label", statusLabel);
  window.setTimeout(() => {
    if (!button.isConnected) return;
    button.classList.remove("is-copied", "is-failed");
    button.title = "复制";
    button.setAttribute("aria-label", "复制");
  }, 1100);
}

async function copyText(text: string): Promise<CopyTextResult> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return { ok: true, method: "clipboard" };
    }
  } catch (error: unknown) {
    const fallback = copyTextWithSelection(text);
    if (fallback.ok) {
      return fallback;
    }
    return {
      ok: false,
      method: "none",
      errorMessage: error instanceof Error ? error.message : "Clipboard API 复制失败。"
    };
  }

  return copyTextWithSelection(text);
}

function copyTextWithSelection(text: string): CopyTextResult {
  const host = document.body ?? document.documentElement;
  if (!host) {
    return { ok: false, method: "none", errorMessage: "当前页面不支持创建复制区域。" };
  }

  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "true");
  textarea.style.position = "fixed";
  textarea.style.top = "-1000px";
  textarea.style.left = "-1000px";
  textarea.style.width = "1px";
  textarea.style.height = "1px";
  textarea.style.opacity = "0";
  host.append(textarea);

  const activeElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  textarea.focus();
  textarea.select();
  textarea.setSelectionRange(0, textarea.value.length);

  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  } finally {
    textarea.remove();
    activeElement?.focus({ preventScroll: true });
  }

  return ok
    ? { ok: true, method: "execCommand" }
    : { ok: false, method: "none", errorMessage: "浏览器拒绝复制操作。" };
}

async function refreshReplyMessage(message: ConversationMessage): Promise<void> {
  if (loading) {
    return;
  }

  const index = conversationMessages.findIndex((item) => item.id === message.id);
  if (index < 0) {
    return;
  }

  conversationMessages = conversationMessages.slice(0, index);
  renderConversation();
  workingText = message.sourceText;
  activeContextFiles = message.sourceFiles ? [...message.sourceFiles] : [];
  activeAction = message.action;
  await runAction(message.action, message.triggerSource, message.userQuestion);
}

function rateReply(message: ConversationMessage, rating: MessageRating): void {
  const nextRating = message.rating === rating ? undefined : rating;
  updateConversationMessage(message.id, (item) => ({
    ...item,
    rating: nextRating
  }));
}

function buildConversationContext(): string {
  const history = conversationMessages
    .filter((message) => message.content.trim())
    .map((message) => `${message.role === "user" ? "自定义" : "AI"}：${message.content.trim()}`)
    .join("\n\n");

  const source = (baseConversationText || workingText).slice(0, 4000);
  const historyText = history ? `对话历史：\n${history}` : "";
  const remaining = Math.max(0, MAX_CONTEXT_TEXT_LENGTH - source.length - 2);
  return [source, historyText.slice(-remaining)].filter(Boolean).join("\n\n").slice(-MAX_CONTEXT_TEXT_LENGTH);
}

function formatDurationSeconds(durationMs: number): string {
  return Math.max(0, durationMs / 1000).toFixed(1);
}

function createMessageId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function autoResizeTextarea(textarea: HTMLTextAreaElement): void {
  textarea.style.height = "auto";
  textarea.style.height = `${Math.min(textarea.scrollHeight, 132)}px`;
  textarea.style.overflowY = textarea.scrollHeight > 132 ? "auto" : "hidden";
}

function getUiIcon(name: "close" | "send" | "stop"): string {
  if (name === "close") {
    return `<svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"></path><path d="m6 6 12 12"></path></svg>`;
  }

  if (name === "stop") {
    return `<svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="7" width="10" height="10" rx="2"></rect></svg>`;
  }

  return `<svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h13"></path><path d="m13 6 6 6-6 6"></path></svg>`;
}

function getReplyActionIcon(action: string): string {
  if (action === "copy") {
    return `<svg viewBox="0 0 24 24" fill="none" stroke-width="1.8"><rect x="9" y="9" width="10" height="12" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1"></path></svg>`;
  }

  if (action === "refresh") {
    return `<svg viewBox="0 0 24 24" fill="none" stroke-width="1.8"><path d="M21 12a9 9 0 0 1-15.1 6.6"></path><path d="M3 12A9 9 0 0 1 18.1 5.4"></path><path d="M18 2v4h-4"></path><path d="M6 22v-4h4"></path></svg>`;
  }

  if (action === "like") {
    return `<svg viewBox="0 0 24 24" fill="none" stroke-width="1.8"><path d="M7 10v11"></path><path d="M15 6.5 14 10h5.3a2 2 0 0 1 2 2.3l-1.2 7a2 2 0 0 1-2 1.7H7l-4-1V10h4l5-7a2 2 0 0 1 3 3.5Z"></path></svg>`;
  }

  return `<svg viewBox="0 0 24 24" fill="none" stroke-width="1.8"><path d="M7 14V3"></path><path d="M15 17.5 14 14h5.3a2 2 0 0 0 2-2.3l-1.2-7a2 2 0 0 0-2-1.7H7L3 4v10h4l5 7a2 2 0 0 0 3-3.5Z"></path></svg>`;
}

async function askFollowUp(): Promise<void> {
  const question = questionInput.value.trim();
  if (!question) {
    questionInput.focus();
    return;
  }

  if (!conversationMessages.length && assistantView === "selectionActions") {
    await submitInitialQuestion(question, "selection", workingText || selectedText);
    return;
  }

  if (await tryRunBuiltInSkill(question, "followUp")) {
    questionInput.value = "";
    autoResizeTextarea(questionInput);
    return;
  }

  const normalTurn = settings.serviceMode === "dsh";
  const action = normalTurn ? "custom" : activeAction;
  const sourceText = normalTurn ? question : buildConversationContext();
  appendConversationMessage({
    role: "user",
    content: question,
    action,
    triggerSource: "followUp",
    status: "done",
    sourceText,
    userQuestion: question
  });
  questionInput.value = "";
  autoResizeTextarea(questionInput);
  workingText = sourceText;
  await runAction(action, "followUp", normalTurn ? undefined : question);
}

async function submitInitialQuestion(
  question: string,
  triggerSource: TriggerSource,
  sourceOverride?: string,
  includePageContext = false
): Promise<void> {
  if (loading) {
    return;
  }

  if (await tryRunBuiltInSkill(question, triggerSource)) {
    quickQuestionInput.value = "";
    questionInput.value = "";
    autoResizeTextarea(quickQuestionInput);
    autoResizeTextarea(questionInput);
    return;
  }

  const action: SelectionAction = includePageContext ? "summarize" : "custom";
  activeAction = action;
  const start = await resolveConversationStart({
    question,
    explicitContext: sourceOverride,
    includePageContext,
    readPageText: collectPageText
  });
  const sourceText = start.sourceText;
  if (start.usedPageContext) {
    contextLabel.textContent = `当前网页 · ${start.contextText.length} 字`;
    contextPrivacy.textContent = "按需读取";
  }
  selectedText = "";
  workingText = sourceText;
  baseConversationText = sourceText;
  appendConversationMessage({
    role: "user",
    content: question,
    action,
    triggerSource,
    status: "done",
    sourceText,
    userQuestion: question
  });
  quickQuestionInput.value = "";
  questionInput.value = "";
  autoResizeTextarea(quickQuestionInput);
  autoResizeTextarea(questionInput);
  setAssistantView("result");
  await runAction(action, triggerSource, start.contextText ? question : undefined);
}

function confirmSkill(message: string): Promise<boolean> {
  const dialog = document.createElement("dialog");
  dialog.className = "yunai-skill-confirm";
  dialog.setAttribute("aria-label", "确认执行技能");
  const text = document.createElement("p");
  text.textContent = message;
  dialog.append(text);
  for (const [label, value] of [["取消", "cancel"], ["确认执行", "allow"]]) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", () => dialog.close(value));
    dialog.append(button);
  }
  panel.append(dialog);
  return new Promise(resolve => {
    dialog.addEventListener("close", () => { dialog.remove(); resolve(dialog.returnValue === "allow"); }, { once: true });
    dialog.showModal();
  });
}

async function tryRunBuiltInSkill(question: string, triggerSource: TriggerSource): Promise<boolean> {
  const userSkills = await getCachedUserSkills();
  const command = resolveBuiltInSkillCommand(question, [...listBuiltInSkills(), ...userSkills]);
  if (!command) return false;

  activeAction = "custom";
  appendConversationMessage({
    role: "user",
    content: question,
    action: "custom",
    triggerSource,
    status: "done",
    sourceText: question,
    userQuestion: question,
    kind: "skill"
  });
  setAssistantView("result");

  const generation = panelGeneration;
  if (needsBuiltInSkillConfirmation(command) && !await confirmSkill(buildBuiltInSkillConfirmation(command))) {
    if (generation !== panelGeneration) return true;
    appendConversationMessage({
      role: "assistant",
      content: `已取消执行「${command.skill.name}」。`,
      action: "custom",
      triggerSource,
      status: "done",
      sourceText: question,
      userQuestion: question,
      kind: "skill"
    });
    return true;
  }

  const assistantMessage = appendConversationMessage({
    role: "assistant",
    content: "",
    action: "custom",
    triggerSource,
    status: "streaming",
    sourceText: question,
    userQuestion: question,
    kind: "skill"
  });
  setLoadingState(true);
  const response = (await chrome.runtime.sendMessage({
    type: "yunai:executeBuiltInSkill",
    payload: {
      skillId: command.skill.id,
      operation: command.operation,
      intervalMinutes: command.intervalMinutes
    }
  } satisfies RuntimeMessage).catch((error: unknown) => ({
    ok: false,
    message: error instanceof Error ? error.message : "项目内置 Skill 执行失败。",
    error: "项目内置 Skill 执行失败。",
    skillId: command.skill.id,
    operation: command.operation
  }))) as SkillExecutionResponse;
  setLoadingState(false);
  updateConversationMessage(assistantMessage.id, (message) => ({
    ...message,
    content: response.message,
    status: response.ok ? "done" : "error"
  }));
  saveHistoryNow();
  return true;
}

function needsBuiltInSkillConfirmation(command: ResolvedSkillCommand): boolean {
  return command.skill.requiresConfirmation && (command.operation === "run" || command.operation === "start");
}

function buildBuiltInSkillConfirmation(command: ResolvedSkillCommand): string {
  const interval = command.intervalMinutes
    ? command.intervalMinutes < 1
      ? `${Math.round(command.intervalMinutes * 60)} 秒`
      : `${command.intervalMinutes} 分钟`
    : "单次";
  return [
    `确认执行「${command.skill.name}」？`,
    "",
    `当前站点：${location.origin}`,
    `执行方式：${command.operation === "start" ? `每 ${interval}` : interval}`,
    "",
    "只有首轮脚本真实执行成功后才会创建定时任务。"
  ].join("\n");
}

async function collectPageText(): Promise<string> {
  const texts = [collectLocalPageText()];
  const response = (await chrome.runtime
    .sendMessage({ type: "yunai:collectTabFrameTexts" } satisfies RuntimeMessage)
    .catch(() => null)) as { ok?: boolean; texts?: string[] } | null;
  texts.push(...(response?.texts ?? []));
  return normalizeCollectedPageTexts(texts, MAX_PAGE_TEXT_LENGTH);
}

function collectLocalPageText(): string {
  return collectReadablePageText(MAX_PAGE_TEXT_LENGTH);
}

function handleFrameSelection(text: string, rect?: FrameSelectionMessage["rect"]): void {
  if (!settings.showSelectionButton || isCurrentDomainExcluded()) {
    hideSelectionButton();
    return;
  }

  if (!text.trim()) {
    hideSelectionButton();
    latestSelectionRect = null;
    latestFrameSelectionText = "";
    latestFrameSelectionAt = 0;
    return;
  }

  if (panelMounted && panel.classList.contains("is-open")) {
    return;
  }

  selectedText = text.trim();
  latestFrameSelectionText = selectedText;
  latestFrameSelectionAt = Date.now();
  latestSelectionRect = rect
    ? new DOMRect(rect.left, rect.top, rect.width, rect.height)
    : new DOMRect(window.innerWidth / 2, window.innerHeight / 2, 1, 1);
  positionSelectionButton(latestSelectionRect);
}

function onPanelPointerDown(event: PointerEvent): void {
  if (
    event.button !== 0 ||
    settings.windowMode !== "floating" ||
    !panel.classList.contains("is-open") ||
    (event.target instanceof Element && event.target.closest("button, input, textarea, select, a"))
  ) {
    return;
  }

  const rect = panel.getBoundingClientRect();
  event.preventDefault();
  panelDragState = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    offsetX: event.clientX - rect.left,
    offsetY: event.clientY - rect.top,
    dragging: false
  };
  panelHeader.setPointerCapture?.(event.pointerId);
  document.addEventListener("pointermove", onPanelPointerMove, true);
  document.addEventListener("pointerup", onPanelPointerUp, true);
  document.addEventListener("pointercancel", onPanelPointerUp, true);
}

function onPanelPointerMove(event: PointerEvent): void {
  if (!panelDragState || event.pointerId !== panelDragState.pointerId) {
    return;
  }

  const deltaX = event.clientX - panelDragState.startX;
  const deltaY = event.clientY - panelDragState.startY;
  if (!panelDragState.dragging && Math.hypot(deltaX, deltaY) > DRAG_THRESHOLD) {
    panelDragState.dragging = true;
    panel.classList.add("is-dragging");
  }

  if (!panelDragState.dragging) {
    return;
  }

  event.preventDefault();
  const rect = panel.getBoundingClientRect();
  const margin = getFloatingPanelMargin();
  panel.style.left = `${clamp(
    event.clientX - panelDragState.offsetX,
    margin,
    window.innerWidth - rect.width - margin
  )}px`;
  panel.style.top = `${clamp(
    event.clientY - panelDragState.offsetY,
    margin,
    window.innerHeight - rect.height - margin
  )}px`;
  panel.style.right = "";
}

function onPanelPointerUp(event: PointerEvent): void {
  if (!panelDragState || event.pointerId !== panelDragState.pointerId) {
    return;
  }

  if (panelDragState.dragging) {
    event.preventDefault();
  }
  cancelPanelDrag();
  scheduleFloatingPanelClamp();
}

function cancelPanelDrag(): void {
  if (!panelDragState) {
    return;
  }

  const pointerId = panelDragState.pointerId;
  document.removeEventListener("pointermove", onPanelPointerMove, true);
  document.removeEventListener("pointerup", onPanelPointerUp, true);
  document.removeEventListener("pointercancel", onPanelPointerUp, true);
  panel.classList.remove("is-dragging");
  try {
    if (panelHeader.hasPointerCapture?.(pointerId)) {
      panelHeader.releasePointerCapture(pointerId);
    }
  } catch {
    // Pointer capture may already be released by the browser.
  }
  panelDragState = null;
}

function onFloatingPointerDown(event: PointerEvent): void {
  if (event.button !== 0) {
    return;
  }

  event.preventDefault();
  event.stopPropagation();
  const rect = floatingButton.getBoundingClientRect();
  dragState = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    offsetX: event.clientX - rect.left,
    offsetY: event.clientY - rect.top,
    dragging: false
  };
  document.addEventListener("pointermove", onFloatingPointerMove, true);
  document.addEventListener("pointerup", onFloatingPointerUp, true);
  document.addEventListener("pointercancel", onFloatingPointerUp, true);
}

function onFloatingPointerMove(event: PointerEvent): void {
  if (!dragState || event.pointerId !== dragState.pointerId) {
    return;
  }

  const deltaX = event.clientX - dragState.startX;
  const deltaY = event.clientY - dragState.startY;

  if (!dragState.dragging && Math.hypot(deltaX, deltaY) > DRAG_THRESHOLD) {
    dragState.dragging = true;
    suppressNextFloatingClick = true;
    floatingButton.classList.add("is-dragging");
    closePanel();
  }

  if (!dragState.dragging) {
    return;
  }

  event.preventDefault();
  const left = clamp(
    event.clientX - dragState.offsetX,
    FLOATING_ICON_MARGIN,
    window.innerWidth - FLOATING_ICON_SIZE - FLOATING_ICON_MARGIN
  );
  const top = clamp(
    event.clientY - dragState.offsetY,
    FLOATING_ICON_MARGIN,
    window.innerHeight - FLOATING_ICON_SIZE - FLOATING_ICON_MARGIN
  );
  floatingButton.style.left = `${left}px`;
  floatingButton.style.top = `${top}px`;
  floatingButton.style.right = "";
}

function onFloatingPointerUp(event: PointerEvent): void {
  if (!dragState || event.pointerId !== dragState.pointerId) {
    return;
  }

  event.preventDefault();
  event.stopPropagation();
  document.removeEventListener("pointermove", onFloatingPointerMove, true);
  document.removeEventListener("pointerup", onFloatingPointerUp, true);
  document.removeEventListener("pointercancel", onFloatingPointerUp, true);
  floatingButton.classList.remove("is-dragging");

  if (dragState.dragging) {
    const rect = floatingButton.getBoundingClientRect();
    const side = rect.left + rect.width / 2 < window.innerWidth / 2 ? "left" : "right";
    const y = clamp(
      rect.top,
      FLOATING_ICON_MARGIN,
      window.innerHeight - FLOATING_ICON_SIZE - FLOATING_ICON_MARGIN
    );
    settings = mergeSettings({
      ...settings,
      floatingIconPosition: { side, y }
    });
    floatingButton.classList.add("is-snapping");
    positionFloatingButtonFromSettings();
    window.setTimeout(() => {
      floatingButton.classList.remove("is-snapping");
    }, 220);
    void chrome.runtime.sendMessage({
      type: "yunai:updateFloatingPosition",
      payload: { side, y }
    } satisfies RuntimeMessage).catch(() => undefined);
  }

  dragState = null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

}
export {};
