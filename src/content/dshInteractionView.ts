import { renderDshBrowserRead } from "./dshBrowserView";
import type { DshBrowserReply } from "../shared/dshBrowser";
import { buildDshAnswers, dshInteractionKind, dshInteractionTitle, hasDshAnswer, stringifyDshInteractionPayload } from "../shared/dshInteraction";
import type { DshAnswerDraft } from "../shared/dshInteraction";
import type { DshAnswer, DshQuestion, DshQuestionState, RuntimeMessage } from "../shared/types";

export interface DshInteractionViewDeps {
  messageId: string;
  currentSessionId: () => string;
  renderMarkdown: (source: string) => HTMLElement;
  autoResizeTextarea: (element: HTMLTextAreaElement) => void;
  sendMessage: (message: RuntimeMessage) => Promise<DshBrowserReply | undefined>;
  onAnswered: (callId: string, patch: { answers?: DshAnswer[]; decision?: "allowed-once" | "rejected" }) => void;
}

/**
 * 渲染任意 DSH 交互卡片：
 * - question：选项、多选、纯输入框、detail、plan-review；
 * - approval：允许一次/拒绝；
 * - 其他 kind：保留原始 payload，提示到 DSH 处理，不中断会话。
 */
export function renderDshInteractionCards(batches: DshQuestionState[], deps: DshInteractionViewDeps): HTMLElement {
  const wrap = document.createElement("div");
  wrap.className = "yunai-question-list";

  for (const batch of batches) {
    const kind = dshInteractionKind(batch);
    const card = document.createElement("section");
    card.className = "yunai-question-card";
    card.dataset.kind = kind;
    if (kind === "approval") card.classList.add("is-approval");
    if (kind !== "question" && kind !== "approval" && kind !== "browser-read") card.classList.add("is-unknown");
    if (batch.submitted) card.classList.add("is-submitted");

    const head = document.createElement("div");
    head.className = "yunai-question-head";
    const title = document.createElement("strong");
    title.textContent = dshInteractionTitle(batch);
    if (kind === "question" && batch.questions.length > 1) title.textContent += ` · ${batch.questions.length} 个问题`;
    head.append(title);
    const tag = document.createElement("span");
    tag.className = "yunai-question-tag";
    tag.textContent = batch.submitted ? "已应答" : kind === "approval" ? "等待授权" : "等待应答";
    head.append(tag);
    card.append(head);

    if (batch.submitted) {
      const done = document.createElement("p");
      done.className = "yunai-question-done";
      if (kind === "browser-read") {
        done.textContent = batch.decision === "rejected" ? "已拒绝本次页面读取。" : "本次页面正文已发送，DSH 将继续处理。";
      } else if (kind === "approval") {
        done.textContent = batch.decision === "allowed-once"
          ? "已允许一次，DSH 将继续处理。"
          : batch.decision === "rejected"
            ? "已拒绝本次操作。"
            : "授权已提交，DSH 将继续处理。";
      } else {
        done.textContent = "已提交回答，DSH 将继续处理。";
      }
      card.append(done);
      wrap.append(card);
      continue;
    }

    if (kind === "browser-read") {
      renderDshBrowserRead(card, batch, deps);
      wrap.append(card);
      continue;
    }

    if (kind === "approval") {
      renderApprovalBody(card, batch, deps);
      wrap.append(card);
      continue;
    }

    if (kind !== "question") {
      renderUnknownInteractionBody(card, batch);
      wrap.append(card);
      continue;
    }

    renderQuestionBody(card, batch, deps);
    wrap.append(card);
  }

  return wrap;
}

function renderQuestionBody(card: HTMLElement, batch: DshQuestionState, deps: DshInteractionViewDeps): void {
  const selections = new Map<string, Set<string>>();
  const customs = new Map<string, HTMLInputElement | HTMLTextAreaElement>();
  for (const question of batch.questions) {
    selections.set(question.id, new Set());
    const block = document.createElement("div");
    block.className = "yunai-question-block";
    block.dataset.questionId = question.id;

    if (question.detail) {
      const detail = document.createElement("div");
      detail.className = "yunai-question-detail";
      if (question.intent?.kind === "plan-review") {
        const plan = document.createElement("details");
        plan.className = "yunai-question-plan";
        plan.open = true;
        const planSummary = document.createElement("summary");
        planSummary.textContent = "查看计划全文";
        const planBody = document.createElement("div");
        planBody.className = "yunai-question-plan-body";
        planBody.append(deps.renderMarkdown(question.detail));
        plan.append(planSummary, planBody);
        detail.append(plan);
      } else {
        detail.textContent = question.detail;
      }
      block.append(detail);
    }

    const text = document.createElement("p");
    text.className = "yunai-question-text";
    text.textContent = question.question;
    block.append(text);

    if (question.options?.length) {
      const options = document.createElement("div");
      options.className = "yunai-question-options";
      for (const option of question.options) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "yunai-question-option";
        button.dataset.label = option.label;
        const optionLabel = document.createElement("strong");
        optionLabel.textContent = option.label;
        button.append(optionLabel);
        if (option.description) {
          const optionDesc = document.createElement("small");
          optionDesc.textContent = option.description;
          button.append(optionDesc);
        }
        button.addEventListener("click", () => {
          const selected = selections.get(question.id)!;
          if (question.multiSelect) {
            if (selected.has(option.label)) selected.delete(option.label);
            else selected.add(option.label);
          } else {
            selected.clear();
            selected.add(option.label);
          }
          options.querySelectorAll<HTMLElement>(".yunai-question-option").forEach((item) => {
            item.classList.toggle("is-selected", selected.has(item.dataset.label || ""));
          });
        });
        options.append(button);
      }
      block.append(options);
    }

    const control = createQuestionAnswerControl(question, deps.autoResizeTextarea);
    control.setAttribute("aria-label", question.question);
    customs.set(question.id, control);
    block.append(control);
    card.append(block);
  }

  const actions = document.createElement("div");
  actions.className = "yunai-question-actions";
  const submit = document.createElement("button");
  submit.type = "button";
  submit.className = "yunai-question-submit is-primary";
  submit.textContent = "提交回答";
  const status = document.createElement("span");
  status.className = "yunai-question-status";
  status.textContent = batch.questions.length > 1
    ? "逐项填写后提交，留空表示跳过；DSH 将继续当前任务"
    : "填写后提交，DSH 将继续当前任务";
  submit.addEventListener("click", () => {
    const drafts: Record<string, DshAnswerDraft> = {};
    for (const question of batch.questions) {
      drafts[question.id] = {
        selected: [...(selections.get(question.id) ?? [])],
        custom: customs.get(question.id)?.value.trim() ?? ""
      };
    }
    if (!batch.questions.some((question) => hasDshAnswer(drafts[question.id]))) {
      status.textContent = "请选择一个选项或输入回答。";
      return;
    }
    const answers = buildDshAnswers(batch.questions, drafts);
    submit.disabled = true;
    status.textContent = "提交中…";
    void deps.sendMessage({
      type: "yunai:dshAnswer",
      payload: {
        sessionId: batch.sessionId || deps.currentSessionId(),
        callId: batch.callId,
        answers
      }
    }).then((response) => {
      if (!response?.ok) throw new Error(response?.error || "提交失败。");
      deps.onAnswered(batch.callId, { answers });
    }).catch((error: unknown) => {
      submit.disabled = false;
      status.textContent = error instanceof Error ? error.message : "提交失败。";
    });
  });
  actions.append(submit, status);
  card.append(actions);
}

function createQuestionAnswerControl(question: DshQuestion, autoResizeTextarea: (element: HTMLTextAreaElement) => void): HTMLInputElement | HTMLTextAreaElement {
  const input = question.input ?? {};
  const multiline = input.multiline === true || input.type === "textarea" || (!question.options?.length && (question.detail?.length ?? 0) > 80);
  if (multiline) {
    const textarea = document.createElement("textarea");
    textarea.className = "yunai-question-custom is-textarea";
    textarea.rows = 2;
    textarea.placeholder = input.placeholder || (question.options?.length ? "或输入自定义回答" : "输入回答");
    textarea.value = input.value || input.defaultValue || "";
    if (input.maxLength) textarea.maxLength = input.maxLength;
    textarea.addEventListener("input", () => autoResizeTextarea(textarea));
    return textarea;
  }
  const custom = document.createElement("input");
  const allowedTypes = new Set(["text", "password", "number", "email", "url", "tel", "search", "date"]);
  custom.type = input.type && allowedTypes.has(input.type) ? input.type : "text";
  custom.className = "yunai-question-custom";
  custom.placeholder = input.placeholder || (question.options?.length ? "或输入自定义回答" : "输入回答");
  custom.value = input.value || input.defaultValue || "";
  if (input.maxLength) custom.maxLength = input.maxLength;
  return custom;
}

function renderApprovalBody(card: HTMLElement, batch: DshQuestionState, deps: DshInteractionViewDeps): void {
  const body = document.createElement("div");
  body.className = "yunai-question-block";
  const text = document.createElement("p");
  text.className = "yunai-question-text";
  text.textContent = batch.displayReason || batch.reason || "DSH 需要你对一次敏感操作做出决定。";
  body.append(text);
  if (batch.toolName) {
    const tool = document.createElement("p");
    tool.className = "yunai-question-tool";
    tool.textContent = `工具：${batch.toolName}`;
    body.append(tool);
  }
  card.append(body);

  const actions = document.createElement("div");
  actions.className = "yunai-question-actions";
  const status = document.createElement("span");
  status.className = "yunai-question-status";
  status.textContent = "允许仅对本次操作生效";
  const decide = (decision: "allowed-once" | "rejected") => {
    actions.querySelectorAll<HTMLButtonElement>("button").forEach((button) => { button.disabled = true; });
    status.textContent = "提交中…";
    void deps.sendMessage({
      type: "yunai:dshApproval",
      payload: {
        sessionId: batch.sessionId || deps.currentSessionId(),
        callId: batch.callId,
        decision
      }
    }).then((response) => {
      if (!response?.ok) throw new Error(response?.error || "提交失败。");
      deps.onAnswered(batch.callId, { decision });
    }).catch((error: unknown) => {
      actions.querySelectorAll<HTMLButtonElement>("button").forEach((button) => { button.disabled = false; });
      status.textContent = error instanceof Error ? error.message : "提交失败。";
    });
  };
  const allow = document.createElement("button");
  allow.type = "button";
  allow.className = "yunai-question-submit is-primary";
  allow.textContent = "允许一次";
  allow.addEventListener("click", () => decide("allowed-once"));
  const reject = document.createElement("button");
  reject.type = "button";
  reject.className = "yunai-question-reject";
  reject.textContent = "拒绝";
  reject.addEventListener("click", () => decide("rejected"));
  actions.append(allow, reject, status);
  card.append(actions);
}

function renderUnknownInteractionBody(card: HTMLElement, batch: DshQuestionState): void {
  const note = document.createElement("p");
  note.className = "yunai-question-text";
  note.textContent = "DSH 返回了当前版本尚未识别的交互形式，原始内容如下；请在 DSH 界面完成应答。";
  const details = document.createElement("details");
  details.className = "yunai-question-raw";
  const summary = document.createElement("summary");
  summary.textContent = "查看原始交互数据";
  const pre = document.createElement("pre");
  pre.textContent = stringifyDshInteractionPayload(batch);
  details.append(summary, pre);
  card.append(note, details);
}
