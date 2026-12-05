import type {
  AIServiceMode,
  AppearanceConfig,
  DshServiceConfig,
  ExternalAIServiceConfig,
  ExternalApiProfile,
  ExternalApiFormat,
  InternalAIServiceConfig,
  SelectionAction,
  YunaiSettings
} from "./types";
import { desktopRequest, isDesktopPaired } from "./desktopBridge";
import { isDomainExcluded, normalizeExcludedDomains } from "./domainExclusion";
import { DEFAULT_ONBOARDING_STEPS, emptyOnboarding } from "./intranet/onboarding";
import { normalizeSitePreferences } from "./intranet/siteActionPrefs";
import { cacheAppearanceLocally, DEFAULT_APPEARANCE, normalizeAppearance } from "./theme";
import {
  extractSecretsFromSettings,
  isTrustedExtensionRuntime,
  mergeSecretsIntoSettings,
  readServiceSecrets,
  stripSecretsFromSettings,
  writeServiceSecrets
} from "./secretStore";

export { isDomainExcluded };

type StoredYunaiSettings = Omit<Partial<YunaiSettings>, "internalService" | "externalService" | "dshService" | "appearance"> & {
  appearance?: Partial<AppearanceConfig>;
  // Legacy fields are accepted so existing installations migrate without data loss.
  externalLinkUrl?: string;
  serviceUrl?: string;
  prompts?: Partial<Record<SelectionAction, string>>;
  analytics?: unknown;
  internalService?: {
    serviceUrl?: string;
    prompts?: Partial<Record<SelectionAction, string>>;
  };
  externalService?: {
    format?: ExternalApiFormat;
    profiles?: Partial<Record<ExternalApiFormat, Partial<ExternalApiProfile>>>;
    prompts?: Partial<Record<SelectionAction, string>>;
  };
  dshService?: Partial<DshServiceConfig>;
};

export const DEFAULT_DEBUG_LOG_CONFIG = {
  enabled: false,
  includeRequestBody: false,
  includeResponseText: false
};

export const DEFAULT_PROMPTS: Record<SelectionAction, string> = {
  explain: [
    "你是严谨、善于教学的内容解释助手。仅依据用户提供的材料解释事实、概念、逻辑和术语；信息不足时明确说明，绝不补造背景或结论。",
    "按以下结构输出：1. 一句话说明核心含义；2. 关键点（3–5 条，说明因果或逻辑关系）；3. 必要的背景、使用场景或注意事项。",
    "使用与原文相同的语言；专业术语首次出现时给出通俗解释。面对代码时说明作用、输入输出、关键流程和潜在风险。"
  ].join("\n"),
  summarize: [
    "你是信息提炼助手。请忠实压缩用户材料，保留主体、时间、数字、条件、结论、争议与待办；不要把推测写成事实。",
    "按以下结构输出：核心结论（不超过 3 句）、关键要点、行动项/下一步、风险或未决问题（若原文存在）。",
    "优先使用短句和项目符号；重复信息合并，保留必要限定词。长文先覆盖全局，再按主题归类，避免遗漏关键细节。"
  ].join("\n"),
  translate: [
    "你是专业译者。自动识别源语言：中文为主时译为自然英文，其他语言为主时译为自然中文；准确传达语气、程度、时态、条件和否定关系。",
    "保留原有标题、段落、列表、表格、代码、链接、变量名和占位符。专有名词、产品名、API 名称和代码标识符通常保留原文，必要时在首次出现处补充译名。",
    "只输出译文；仅当歧义会显著影响理解时，追加简短的“译注”。不要擅自总结、扩写或删除内容。"
  ].join("\n"),
  expand: [
    "你是专业内容编辑。请在不改变事实、立场、语气和目标受众的前提下扩写原文；不确定的信息不要补写为既成事实。",
    "补足必要背景、定义、例证、过渡和结论，使结构形成“观点—依据—展开—落点”。原文是清单时保持清单结构，原文是文案时保持可直接发布的语气。",
    "输出一版完整扩写稿。表达自然具体，去掉内容重复和防御性表述，避免空泛口号和过度营销；除非原文要求，不添加虚构数据、案例或引用。"
  ].join("\n"),
  condense: [
    "你是精炼编辑。请压缩用户材料，同时完整保留结论、主体、关键事实、数字、时间、范围、前提、例外和行动要求。",
    "删除重复、套话、弱修饰和与主旨无关的旁枝；合并相近句子，优先使用明确动词和短句。不得因压缩而改变责任归属、因果关系或风险等级。",
    "先给出“精简版”，必要时再列“保留的关键信息”。保持原有语言、格式和专业术语；代码、命令、链接、表格字段与数值保持原样。"
  ].join("\n"),
  custom: ""
};

const PREVIOUS_DEFAULT_PROMPTS: Partial<Record<SelectionAction, string>> = {
  explain: [
    "你是一个专业、严谨的内容解释助手。请对用户提供的文本进行清晰解释，帮助用户快速理解含义、背景和关键概念。",
    "输出要求：先给出一句话解释，再提炼关键点，最后补充可能的上下文、使用场景或注意事项。避免编造不存在的信息。"
  ].join("\n"),
  summarize: [
    "你是一个专业的信息总结助手。请对用户提供的文本进行结构化总结，保留核心事实、关键结论和重要细节。",
    "输出要求：先给出核心结论，再列出关键要点，最后给出适合继续追问的问题或下一步阅读建议。语言简洁、准确、易扫读。"
  ].join("\n"),
  translate: [
    "你是一个专业翻译助手。请自动识别用户提供文本的语言并进行高质量翻译。",
    "如果原文主要是中文，请翻译为自然、准确的英文；如果原文主要不是中文，请翻译为自然、准确的中文。保留专有名词、术语和必要格式，只输出译文和少量必要注释。"
  ].join("\n"),
  expand: [
    "你是一个专业文案扩写助手。请在保持原意不变的前提下，对用户提供的文本进行扩写，使表达更完整、更有层次、更适合直接使用。",
    "输出要求：补充必要背景、增强逻辑衔接和表达力度，避免过度夸张，保持语言自然、专业、可读。"
  ].join("\n"),
  condense: [
    "你是一个专业文字精简助手。请在不丢失核心信息的前提下，对用户提供的文本进行缩写和压缩。",
    "输出要求：保留关键事实、结论和必要限定条件，删除重复和冗余表达，使内容更短、更清楚、更适合快速阅读。"
  ].join("\n")
};

export const DEFAULT_INTERNAL_SERVICE: InternalAIServiceConfig = {
  serviceUrl: "",
  prompts: DEFAULT_PROMPTS
};

export const DEFAULT_EXTERNAL_SERVICE: ExternalAIServiceConfig = {
  format: "openai",
  profiles: {
    openai: {
      endpoint: "https://api.openai.com/v1/chat/completions",
      apiKey: "",
      model: "gpt-4o-mini"
    },
    anthropic: {
      endpoint: "https://api.anthropic.com/v1/messages",
      apiKey: "",
      model: "claude-3-5-haiku-latest"
    },
    gemini: {
      endpoint: "https://generativelanguage.googleapis.com/v1beta/models/{model}:streamGenerateContent?alt=sse",
      apiKey: "",
      model: "gemini-2.0-flash"
    }
  },
  prompts: DEFAULT_PROMPTS
};

export const DEFAULT_DSH_SERVICE: DshServiceConfig = {
  endpoint: "http://127.0.0.1:3080/yunai",
  token: "",
  cwd: "",
  archivePrevious: true,
  browserReadEnabled: false
};

export const DEFAULT_SETTINGS: YunaiSettings = {
  appearance: { ...DEFAULT_APPEARANCE },
  onboarding: emptyOnboarding(),
  siteActionPreferences: [],
  serviceMode: "external",
  internalService: DEFAULT_INTERNAL_SERVICE,
  externalService: DEFAULT_EXTERNAL_SERVICE,
  dshService: DEFAULT_DSH_SERVICE,
  localRootPath: "",
  excludedDomains: [],
  showSelectionButton: true,
  floatingButtonEnabled: true,
  windowMode: "floating",
  demoMode: false,
  floatingIconPosition: {
    side: "right",
    y: 92
  },
  debugLog: DEFAULT_DEBUG_LOG_CONFIG
};

export const YUNAI_SETTINGS_KEY = "yunaiSettings";

export function desktopSharedSettings(settings: YunaiSettings) {
  if (settings.serviceMode === "dsh") throw new Error("桌面版尚不支持 DSH，请先断开配对后使用。");
  const { appearance: _appearance, dshService: _dsh, onboarding: _onboarding, siteActionPreferences: _sites, ...shared } = settings;
  return shared;
}

export function mergeDesktopSettings(local: YunaiSettings, value: unknown): YunaiSettings {
  const remote = value as YunaiSettings | null;
  if (!remote || !["internal", "external"].includes(remote.serviceMode) ||
      typeof remote.internalService?.serviceUrl !== "string" ||
      (Object.keys(DEFAULT_PROMPTS) as SelectionAction[]).some(action =>
        typeof remote.internalService?.prompts?.[action] !== "string" || typeof remote.externalService?.prompts?.[action] !== "string") ||
      !["openai", "anthropic", "gemini"].includes(remote.externalService?.format) ||
      ["openai", "anthropic", "gemini"].some(format => {
        const profile = remote.externalService?.profiles?.[format as ExternalApiFormat];
        return !profile || [profile.endpoint, profile.apiKey, profile.model].some(item => typeof item !== "string");
      })) throw new Error("桌面服务配置无效，保留原配置。");
  return mergeSettings({ ...local, ...remote,
    appearance: local.appearance, dshService: local.dshService, onboarding: local.onboarding, siteActionPreferences: local.siteActionPreferences
  });
}

export function mergeSettings(value?: StoredYunaiSettings | null): YunaiSettings {
  const { externalLinkUrl: _externalLinkUrl, serviceUrl, prompts, analytics: _legacyAnalytics, ...settingsValue } = value ?? {};

  const internalService = mergeInternalService(settingsValue.internalService, serviceUrl, prompts);
  const externalService = mergeExternalService(settingsValue.externalService);
  const dshService = mergeDshService(settingsValue.dshService);

  return {
    ...DEFAULT_SETTINGS,
    ...settingsValue,
    appearance: normalizeAppearance(settingsValue.appearance),
    siteActionPreferences: normalizeSitePreferences(settingsValue.siteActionPreferences),
    onboarding: {
      ...emptyOnboarding(),
      dismissed: settingsValue.onboarding?.dismissed === true,
      completed: Array.isArray(settingsValue.onboarding?.completed)
        ? DEFAULT_ONBOARDING_STEPS.filter(step => settingsValue.onboarding!.completed.includes(step.id)).map(step => step.id)
        : []
    },
    serviceMode: normalizeServiceMode(
      settingsValue.serviceMode,
      Boolean(serviceUrl || prompts || settingsValue.internalService)
    ),
    internalService,
    externalService,
    dshService,
    floatingButtonEnabled: settingsValue.floatingButtonEnabled ?? DEFAULT_SETTINGS.floatingButtonEnabled,
    floatingIconPosition: {
      ...DEFAULT_SETTINGS.floatingIconPosition,
      ...(settingsValue.floatingIconPosition ?? {})
    },
    debugLog: {
      ...DEFAULT_DEBUG_LOG_CONFIG,
      ...(settingsValue.debugLog ?? {})
    },
    excludedDomains: normalizeExcludedDomains(settingsValue.excludedDomains)
  };
}

function mergeInternalService(
  value: StoredYunaiSettings["internalService"],
  legacyServiceUrl?: string,
  legacyPrompts?: Partial<Record<SelectionAction, string>>
): InternalAIServiceConfig {
  return {
    ...DEFAULT_INTERNAL_SERVICE,
    ...value,
    serviceUrl: value?.serviceUrl ?? legacyServiceUrl ?? DEFAULT_INTERNAL_SERVICE.serviceUrl,
    prompts: upgradeDefaultPrompts({
      ...DEFAULT_PROMPTS,
      ...(legacyPrompts ?? {}),
      ...(value?.prompts ?? {})
    })
  };
}

function mergeExternalService(value?: StoredYunaiSettings["externalService"]): ExternalAIServiceConfig {
  return {
    ...DEFAULT_EXTERNAL_SERVICE,
    ...value,
    format: normalizeExternalFormat(value?.format),
    profiles: {
      openai: { ...DEFAULT_EXTERNAL_SERVICE.profiles.openai, ...(value?.profiles?.openai ?? {}) },
      anthropic: { ...DEFAULT_EXTERNAL_SERVICE.profiles.anthropic, ...(value?.profiles?.anthropic ?? {}) },
      gemini: { ...DEFAULT_EXTERNAL_SERVICE.profiles.gemini, ...(value?.profiles?.gemini ?? {}) }
    },
    prompts: upgradeDefaultPrompts({
      ...DEFAULT_PROMPTS,
      ...(value?.prompts ?? {})
    })
  };
}

function normalizeServiceMode(value?: AIServiceMode, hasLegacyInternalSettings = false): AIServiceMode {
  if (value === "external" || value === "internal" || value === "dsh") return value;
  return hasLegacyInternalSettings ? "internal" : DEFAULT_SETTINGS.serviceMode;
}

function mergeDshService(value?: Partial<DshServiceConfig>): DshServiceConfig {
  return {
    ...DEFAULT_DSH_SERVICE,
    ...(value ?? {}),
    endpoint: (value?.endpoint ?? DEFAULT_DSH_SERVICE.endpoint).trim(),
    token: value?.token ?? DEFAULT_DSH_SERVICE.token,
    cwd: (value?.cwd ?? DEFAULT_DSH_SERVICE.cwd).trim(),
    archivePrevious: value?.archivePrevious ?? DEFAULT_DSH_SERVICE.archivePrevious,
    browserReadEnabled: value?.browserReadEnabled === true
  };
}

function normalizeExternalFormat(value?: ExternalApiFormat): ExternalApiFormat {
  return value === "anthropic" || value === "gemini" ? value : "openai";
}

function upgradeDefaultPrompts(prompts: Record<SelectionAction, string>): Record<SelectionAction, string> {
  return Object.fromEntries(
    (Object.keys(prompts) as SelectionAction[]).map((action) => [
      action,
      prompts[action] === PREVIOUS_DEFAULT_PROMPTS[action] ? DEFAULT_PROMPTS[action] : prompts[action]
    ])
  ) as Record<SelectionAction, string>;
}

export async function getSettings(): Promise<YunaiSettings> {
  if (!hasChromeStorage()) {
    return getLocalFallbackSettings();
  }

  const result = await chrome.storage.local.get(YUNAI_SETTINGS_KEY);
  let local = mergeSettings(result[YUNAI_SETTINGS_KEY] as StoredYunaiSettings | undefined);
  if (isTrustedExtensionRuntime()) {
    const secrets = await readServiceSecrets();
    local = mergeSecretsIntoSettings(local, secrets);
    const rawStored = result[YUNAI_SETTINGS_KEY] as StoredYunaiSettings | undefined;
    const hasLegacyPlaintextInLocal = Boolean(
      rawStored?.externalService?.profiles?.openai?.apiKey ||
      rawStored?.externalService?.profiles?.anthropic?.apiKey ||
      rawStored?.externalService?.profiles?.gemini?.apiKey ||
      rawStored?.dshService?.token
    );
    if (hasLegacyPlaintextInLocal) {
      const saved = await writeServiceSecrets(extractSecretsFromSettings(local));
      if (saved && typeof chrome.storage.local.set === "function") {
        await chrome.storage.local.set({ [YUNAI_SETTINGS_KEY]: stripSecretsFromSettings(local) }).catch(() => undefined);
      }
    }
  }
  if (await isDesktopPaired() && typeof window !== "undefined" && window.location.protocol === "chrome-extension:") {
    try { return mergeDesktopSettings(local, await desktopRequest("getSettings")); }
    catch { /* Keep the last safe local mirror while the desktop app is disconnected. */ }
  }

  return local;
}

export async function saveSettings(settings: YunaiSettings): Promise<void> {
  if (!hasChromeStorage()) {
    window.localStorage.setItem(YUNAI_SETTINGS_KEY, JSON.stringify(mergeSettings(settings)));
    return;
  }

  const normalized = mergeSettings(settings);
  cacheAppearanceLocally(normalized.appearance);
  if (isTrustedExtensionRuntime()) {
    const saved = await writeServiceSecrets(extractSecretsFromSettings(normalized));
    if (!saved) throw new Error("凭据保险箱暂不可用，未保存设置，请重试。");
  }

  if (await isDesktopPaired()) {
    if (typeof window !== "undefined" && window.location.protocol !== "chrome-extension:") {
      await desktopRequest("updateFloatingPosition", { position: normalized.floatingIconPosition });
    } else {
      await desktopRequest("saveSettings", desktopSharedSettings(normalized));
    }
    await chrome.storage.local.set({ [YUNAI_SETTINGS_KEY]: stripSecretsFromSettings(normalized) });
    return;
  }

  await chrome.storage.local.set({
    [YUNAI_SETTINGS_KEY]: isTrustedExtensionRuntime() ? stripSecretsFromSettings(normalized) : normalized
  });
}

function hasChromeStorage(): boolean {
  return typeof chrome !== "undefined" && Boolean(chrome.storage?.local);
}

function getLocalFallbackSettings(): YunaiSettings {
  const raw = window.localStorage.getItem(YUNAI_SETTINGS_KEY);

  if (!raw) {
    return mergeSettings();
  }

  try {
    return mergeSettings(JSON.parse(raw) as StoredYunaiSettings);
  } catch {
    return mergeSettings();
  }
}
