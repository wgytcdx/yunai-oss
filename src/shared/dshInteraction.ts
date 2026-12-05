import type {
  DshAnswer,
  DshInteractionBatch,
  DshQuestion,
  DshQuestionInput,
  DshQuestionIntent,
  DshQuestionOption,
  DshQuestionState
} from "./types";

export interface DshAnswerDraft {
  selected: string[];
  custom: string;
}

export interface NormalizeInteractionOptions {
  sessionId?: string;
  fallbackCallId?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function firstText(...values: unknown[]): string {
  for (const value of values) {
    const result = text(value);
    if (result) return result;
  }
  return "";
}

function localizedText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (!isRecord(value)) return "";
  return firstText(value.zh, value["zh-CN"], value["zh-Hans"], value.en, value.default);
}

function normalizeOption(value: unknown): DshQuestionOption | null {
  if (typeof value === "string") {
    const label = value.trim();
    return label ? { label } : null;
  }
  if (!isRecord(value)) return null;
  const label = firstText(value.label, value.value, value.text, value.name);
  if (!label) return null;
  const description = firstText(value.description, value.detail, value.hint);
  return {
    ...value,
    label,
    ...(description ? { description } : {})
  };
}

function normalizeOptions(value: unknown): DshQuestionOption[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const options = value.map(normalizeOption).filter((option): option is DshQuestionOption => option !== null);
  return options.length ? options : undefined;
}

function normalizeInput(value: unknown, question: Record<string, unknown>): DshQuestionInput | undefined {
  const candidate = isRecord(value) ? value : typeof value === "string" ? { type: value } : undefined;
  const type = firstText(candidate?.type, question.inputType, question.control);
  const placeholder = firstText(candidate?.placeholder, question.placeholder);
  const inputValue = firstText(candidate?.value, candidate?.defaultValue, question.value, question.defaultValue);
  const multiline = candidate?.multiline === true
    || type === "textarea"
    || question.multiline === true
    || question.rows !== undefined;
  const maxLength = Number(candidate?.maxLength ?? question.maxLength);
  if (!candidate && !placeholder && !multiline && !inputValue) return undefined;
  return {
    ...(candidate ?? {}),
    ...(type ? { type } : {}),
    ...(placeholder ? { placeholder } : {}),
    ...(inputValue ? { value: inputValue } : {}),
    ...(multiline ? { multiline: true } : {}),
    ...(Number.isFinite(maxLength) && maxLength > 0 ? { maxLength } : {})
  };
}

function normalizeIntent(value: unknown): DshQuestionIntent | undefined {
  if (!isRecord(value)) return undefined;
  const kind = text(value.kind);
  if (!kind) return undefined;
  return { ...value, kind };
}

/** 把一个 DSH question 对象归一化为可渲染结构；未知字段原样保留。 */
export function normalizeDshQuestion(value: unknown, index = 0): DshQuestion | null {
  if (!isRecord(value)) return null;
  const intent = normalizeIntent(value.intent);
  const display = isRecord(intent?.display) ? intent.display : undefined;
  const question = firstText(localizedText(display?.question), value.question, value.label, value.title, value.prompt, value.text);
  if (!question) return null;
  const id = firstText(value.id, value.name, value.key) || `q${index + 1}`;
  const detail = firstText(localizedText(display?.detail), value.detail, value.description, value.help, value.hint);
  const options = normalizeOptions(value.options ?? value.choices);
  const multiSelect = typeof value.multiSelect === "boolean"
    ? value.multiSelect
    : typeof value.multi_select === "boolean"
      ? value.multi_select
      : undefined;
  const input = normalizeInput(value.input, value);
  return {
    ...value,
    id,
    question,
    ...(detail && detail !== question ? { detail } : {}),
    ...(multiSelect !== undefined ? { multiSelect } : {}),
    ...(options ? { options } : {}),
    ...(input ? { input } : {}),
    ...(intent ? { intent } : {})
  };
}

/** 兼容数组、单问题对象以及 { questions: [...] } 包装。 */
export function normalizeDshQuestions(value: unknown): DshQuestion[] {
  if (Array.isArray(value)) {
    return value.map((item, index) => normalizeDshQuestion(item, index)).filter((item): item is DshQuestion => item !== null);
  }
  if (!isRecord(value)) return [];
  if (Array.isArray(value.questions)) return normalizeDshQuestions(value.questions);
  const question = normalizeDshQuestion(value, 0);
  return question ? [question] : [];
}

function kindOf(value: Record<string, unknown>, questions: DshQuestion[]): string {
  const explicit = text(value.kind);
  if (explicit) return explicit;
  if (!questions.length && (value.toolName || value.reason || value.displayReason)) return "approval";
  return "question";
}

/**
 * 把任意 DSH 交互载荷归一化。支持 yunai 网关 v2 的 interaction 信封、
 * 旧版 question 事件以及 approval 事件；无法识别时返回 null。
 */
export function normalizeDshInteraction(
  value: unknown,
  options: NormalizeInteractionOptions = {}
): DshInteractionBatch | null {
  if (!isRecord(value)) return null;
  const payload = isRecord(value.payload) ? value.payload : undefined;
  const questions = normalizeDshQuestions(payload?.questions ?? value.questions ?? payload ?? value);
  const kind = kindOf({ ...value, ...(payload ?? {}) }, questions);
  const callId = firstText(
    value.interactionId,
    value.callId,
    payload?.interactionId,
    payload?.callId,
    isRecord(value.wait) ? value.wait.callId : "",
    options.fallbackCallId
  );
  const sessionId = firstText(value.sessionId, payload?.sessionId, options.sessionId);
  const approvalFields = { ...value, ...(payload ?? {}) };
  if (kind === "question" && !questions.length) return null;
  const rawPayload = payload ?? Object.fromEntries(
    Object.entries(value).filter(([key]) => !["agent", "signal", "wait", "sessionId", "interactionId", "callId", "protocol", "kind", "timed"].includes(key))
  );
  return {
    ...(text(value.protocol) ? { protocol: text(value.protocol) } : {}),
    kind,
    callId,
    ...(sessionId ? { sessionId } : {}),
    ...(typeof (value.timed ?? payload?.timed) === "boolean"
      ? { timed: Boolean(value.timed ?? payload?.timed) }
      : {}),
    questions,
    ...(firstText(approvalFields.toolName) ? { toolName: firstText(approvalFields.toolName) } : {}),
    ...(firstText(approvalFields.reason) ? { reason: firstText(approvalFields.reason) } : {}),
    ...(firstText(approvalFields.displayReason) ? { displayReason: firstText(approvalFields.displayReason) } : {}),
    ...(Object.keys(rawPayload).length ? { payload: rawPayload } : {})
  };
}

/** 合并同一 callId 的 question/interaction 双事件，保留先前提交状态与决策。 */
export function mergeDshInteractionBatch(
  batches: DshQuestionState[],
  batch: DshInteractionBatch
): DshQuestionState[] {
  const next = [...batches];
  const index = next.findIndex((entry) => entry.callId === batch.callId);
  if (index >= 0) {
    next[index] = {
      ...next[index],
      ...batch,
      submitted: next[index].submitted,
      ...(next[index].decision ? { decision: next[index].decision } : {})
    };
  } else {
    next.push({ ...batch, submitted: false });
  }
  return next;
}

/** 归一化后的交互类型，兼容历史记录里没有 kind 的提问批次。 */
export function dshInteractionKind(batch: DshInteractionBatch): string {
  return batch.kind || (batch.toolName && !batch.questions.length ? "approval" : "question");
}

/** 卡片标题；未知交互退回通用文案。 */
export function dshInteractionTitle(batch: DshInteractionBatch): string {
  const kind = dshInteractionKind(batch);
  if (kind === "browser-read") return "DSH 请求读取浏览器页面";
  if (kind === "approval") return firstText(batch.displayReason, batch.reason) || "DSH 请求操作授权";
  const first = batch.questions[0];
  if (first?.intent?.kind === "plan-review") return "计划审阅";
  const header = firstText(first?.header);
  if (header) return header;
  return kind === "question" ? "DSH 需要补充信息" : "DSH 交互";
}

/** 生成 DSH answer batch：单选时 custom 覆盖选项；多选时 custom 追加。 */
export function buildDshAnswers(
  questions: DshQuestion[],
  drafts: Record<string, DshAnswerDraft>
): DshAnswer[] {
  return questions.map((question) => {
    const draft = drafts[question.id] ?? { selected: [], custom: "" };
    const custom = draft.custom.trim();
    const selected = [...draft.selected];
    return {
      id: question.id,
      selected: custom && question.multiSelect !== true ? [] : selected,
      ...(custom ? { custom } : {})
    };
  });
}

/** 判断某个问题是否已填写；未填写的问题按 DSH 契约作为跳过项提交。 */
export function hasDshAnswer(draft: DshAnswerDraft | undefined): boolean {
  return Boolean(draft && (draft.selected.length || draft.custom.trim()));
}

/** 将未知交互载荷整理为可折叠展示的 JSON 文本。 */
export function stringifyDshInteractionPayload(batch: DshInteractionBatch): string {
  try {
    return JSON.stringify(batch.payload ?? batch, null, 2);
  } catch {
    return String(batch.payload ?? batch);
  }
}
