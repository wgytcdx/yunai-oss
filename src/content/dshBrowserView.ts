import type { DshQuestionState } from "../shared/types";
import type { DshBrowserRuntimeMessage } from "../shared/dshBrowser";
import type { DshInteractionViewDeps } from "./dshInteractionView";

export function renderDshBrowserRead(card: HTMLElement, batch: DshQuestionState, deps: DshInteractionViewDeps): void {
  const requestId = typeof batch.payload?.requestId === "string" ? batch.payload.requestId : "";
  const note = document.createElement("p");
  note.className = "yunai-question-text";
  note.textContent = `选择一个页面并预览后，可将本次正文发送给 DSH Agent（${String(batch.payload?.endpoint ?? "已配置网关")}）。只读取顶层页面可见文字，最多 16000 字符，不含输入框、内嵌页面或画布。`;
  const status = document.createElement("p");
  status.className = "yunai-question-status";
  status.setAttribute("role", "status");
  const select = document.createElement("select");
  select.className = "yunai-question-select";
  select.setAttribute("aria-label", "选择允许 DSH 读取的页面");
  select.hidden = true;
  const preview = document.createElement("div");
  preview.className = "yunai-question-block";
  const actions = document.createElement("div");
  actions.className = "yunai-question-actions";
  function button(label: string, variant?: "primary" | "danger"): HTMLButtonElement {
    const result = document.createElement("button");
    result.type = "button";
    result.className = variant ? `yunai-question-submit is-${variant}` : "yunai-question-submit";
    result.textContent = label;
    actions.append(result);
    return result;
  }
  const list = button("选择页面");
  const read = button("预览正文");
  const allow = button("发送本次正文给 DSH", "primary");
  const reject = button("拒绝", "danger");
  read.disabled = true;
  allow.disabled = true;
  let ready = false;
  let busy = false;
  const invalidate = () => { ready = false; allow.disabled = true; preview.replaceChildren(); read.disabled = !select.value; };
  select.addEventListener("change", invalidate);
  async function run(operation: DshBrowserRuntimeMessage["payload"]["operation"]): Promise<void> {
    if (busy) return;
    busy = true;
    for (const control of [list, read, allow, reject, select]) control.disabled = true;
    status.textContent = "处理中…";
    try {
      const response = await deps.sendMessage({ type: "yunai:dshBrowser", payload: {
        requestId, operation, ...(operation === "preview" ? { tabId: Number(select.value) } : {})
      } });
      if (!response?.ok) throw new Error(response?.error || "页面读取失败。");
      if (operation === "list") {
        invalidate();
        select.replaceChildren(new Option("请选择页面", ""));
        for (const page of response.pages ?? []) select.append(new Option(`${page.title} · ${page.url}`, String(page.id)));
        select.hidden = false;
        status.textContent = response.pages?.length ? "选择目标后点击预览；预览内容仍留在浏览器。" : "当前窗口没有可读取的页面。";
      } else if (operation === "preview" && response.preview) {
        const value = response.preview;
        const source = document.createElement("p");
        source.className = "yunai-question-source";
        source.textContent = `${value.title}\n${value.url}\n${value.text.length} 字符${value.truncated ? "，正文已截断" : ""}`;
        const text = document.createElement("pre");
        text.textContent = value.text;
        text.style.cssText = "white-space:pre-wrap;overflow:auto;max-height:240px;overflow-wrap:anywhere";
        preview.replaceChildren(source, text);
        ready = true;
        status.textContent = "请核对以上完整发送内容，再允许本次读取。";
      } else if (operation === "allow" || operation === "reject") {
        deps.onAnswered(batch.callId, { decision: operation === "allow" ? "allowed-once" : "rejected" });
      }
    } catch (error) {
      if (operation !== "reject") invalidate();
      status.textContent = error instanceof Error ? error.message : "页面读取失败。";
    } finally {
      busy = false;
      list.disabled = reject.disabled = select.disabled = false;
      read.disabled = !select.value;
      allow.disabled = !ready;
    }
  }
  list.addEventListener("click", event => { if (event.isTrusted) void run("list"); });
  read.addEventListener("click", event => { if (event.isTrusted) void run("preview"); });
  allow.addEventListener("click", event => { if (event.isTrusted) void run("allow"); });
  reject.addEventListener("click", event => { if (event.isTrusted) void run("reject"); });
  card.append(note, select, preview, actions, status);
}
