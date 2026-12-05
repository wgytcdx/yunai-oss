import { labelForTool, dshProcessTitle, formatDshProcessDuration, shouldKeepDshProcessOpen, summarizeDshProcess } from "../shared/dshProcess";
import type { DshProcessStatus } from "../shared/dshProcess";
import type { DshQuestionState, DshToolEvent } from "../shared/types";

export interface DshProcessMessage {
  id: string;
  status: DshProcessStatus;
  toolEvents?: DshToolEvent[];
  dshQuestions?: DshQuestionState[];
  processDurationMs?: number;
  thinkingDurationMs?: number;
}

function stepContext(event: DshToolEvent): string {
  if (event.args) {
    try {
      const args = JSON.parse(event.args);
      const subject = args?.description ?? args?.file_path ?? args?.path ?? args?.pattern ?? args?.query ?? args?.command ?? args?.url;
      if (typeof subject === "string" && subject.trim()) return subject;
    } catch { return event.args; }
  }
  const firstLine = event.result?.trim().split("\n", 1)[0];
  return firstLine && !/^[{[<]/u.test(firstLine) ? firstLine : "";
}

function renderToolEventList(events: DshToolEvent[], status: DshProcessStatus, messageId: string, openState: Map<string, boolean>): HTMLElement {
  const list = document.createElement("ol");
  list.className = "yunai-tool-events";
  for (const event of events) {
    const row = document.createElement("li");
    row.className = "yunai-tool-row";
    const hasDetail = Boolean(event.args || event.result);
    const head = document.createElement(hasDetail ? "summary" : "div");
    const title = document.createElement("strong");
    const label = labelForTool(event.name ?? "");
    title.textContent = label === "调用工具" && event.name ? event.name : label;
    head.append(title);
    const subject = stepContext(event).replace(/\s+/g, " ").trim();
    const context = document.createElement("span");
    context.className = "yunai-tool-summary";
    context.textContent = (subject.length > 72 ? subject.slice(0, 71) + "…" : subject)
      + (event.status === "call" && status === "streaming" ? " · 执行中" : "");
    head.append(context);
    if (hasDetail) {
      const box = document.createElement("details");
      box.className = "yunai-tool-detail";
      if (event.callId) {
        box.dataset.callId = event.callId;
        const detailKey = `${messageId}:${event.callId}`;
        if (openState.get(detailKey)) box.open = true;
        box.addEventListener("toggle", () => {
          openState.set(detailKey, box.open);
        });
      }
      box.append(head);
      for (const [name, value] of [["参数", event.args], ["输出", event.result]] as const) {
        if (!value) continue;
        const label = document.createElement("small");
        label.textContent = name;
        const pre = document.createElement("pre");
        pre.textContent = value;
        box.append(label, pre);
      }
      row.append(box);
    } else row.append(head);
    list.append(row);
  }
  return list;
}

export function renderDshProcess(message: DshProcessMessage, openState: Map<string, boolean>): HTMLDetailsElement | null {
  const events = message.toolEvents ?? [];
  const questionCount = message.dshQuestions?.length ?? 0;
  if (!events.length && questionCount === 0) return null;

  const details = document.createElement("details");
  details.className = "yunai-process";
  details.open = openState.get(message.id) ?? shouldKeepDshProcessOpen(message.status);

  const summary = document.createElement("summary");
  summary.className = "yunai-process-summary";
  const title = document.createElement("span");
  title.className = "yunai-process-title";
  title.textContent = dshProcessTitle(message.status, message.processDurationMs ?? message.thinkingDurationMs);
  summary.append(title);

  const metaText = summarizeDshProcess(events, questionCount);
  if (events.length || metaText) {
    const meta = document.createElement("span");
    meta.className = "yunai-process-meta";
    meta.textContent = [events.length ? `${events.length} 个步骤` : "", metaText].filter(Boolean).join(" · ");
    summary.append(meta);
  }
  details.append(summary);

  const body = document.createElement("div");
  body.className = "yunai-process-body";
  if (message.thinkingDurationMs !== undefined) {
    const thinking = document.createElement("div");
    thinking.className = "yunai-process-thinking";
    thinking.textContent = `首次响应耗时 ${formatDshProcessDuration(message.thinkingDurationMs)}`;
    body.append(thinking);
  }
  if (events.length) body.append(renderToolEventList(events, message.status, message.id, openState));
  if (body.childElementCount) details.append(body);

  details.addEventListener("toggle", () => {
    if (message.status === "streaming") return;
    openState.set(message.id, details.open);
  });
  return details;
}
