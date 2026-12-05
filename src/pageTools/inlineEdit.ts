import { mountPageTool, pageToolStyles } from "./ui";
import { isDomainExcluded, normalizeExcludedDomains, readExcludedDomains } from "../shared/domainExclusion";
import { acceptedText, applyEdit, captureEdit, textChanges, undoEdit, type EditSnapshot, type EditUndo, type TextChange } from "../shared/editable";
import type { AIStreamPortMessage } from "../shared/types";
import { cancelPicker, pickElement } from "./picker";
let closeEditor: (() => void) | undefined;
const ALLOWED_TONES = new Set(["表达更清晰", "精简措辞", "正式工作语气", "修正错别字"]);

async function readServiceSummaryLabel(): Promise<string> {
  if (typeof chrome === "undefined" || !chrome.storage?.local) return "模型 API";
  const stored = await chrome.storage.local.get("yunaiSettings").catch(() => ({})) as Record<string, unknown>;
  const raw = stored.yunaiSettings as {
    serviceMode?: string;
    externalService?: { format?: string; profiles?: Record<string, { model?: string }> };
  } | undefined;
  if (raw?.serviceMode === "internal") return "企业服务";
  if (raw?.serviceMode === "dsh") return "DSH Agent";
  const format = raw?.externalService?.format === "anthropic" ? "anthropic" : raw?.externalService?.format === "gemini" ? "gemini" : "openai";
  const formatName = format === "anthropic" ? "Anthropic" : format === "gemini" ? "Gemini" : "OpenAI 兼容";
  const model = raw?.externalService?.profiles?.[format]?.model?.trim() || (format === "anthropic" ? "claude-3-5-haiku-latest" : format === "gemini" ? "gemini-2.0-flash" : "gpt-4o-mini");
  return `模型 API · ${formatName} · ${model}`;
}

export function showInlineEditor(element: HTMLElement): void {
  let snapshot: EditSnapshot = captureEdit(element); closeEditor?.();
  const host = document.createElement("div"); host.dataset.yunaiTool = "inline";
  const shadow = host.attachShadow({ mode: "closed" });
  shadow.innerHTML = `<style>${pageToolStyles}
  .panel{position:fixed;z-index:2147483647;right:12px;top:16px;display:flex;flex-direction:column;width:460px;max-width:calc(100% - 24px);max-height:calc(100dvh - 32px - var(--yunai-toolbar-space,0px));overflow:hidden;background:var(--yunai-surface);color:var(--yunai-text);border:1px solid var(--yunai-border);border-radius:16px;box-shadow:0 12px 48px #0005;font:14px/1.6 var(--yunai-font-sans)}
  .panel-heading{display:flex;flex:0 0 auto;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;border-bottom:1px solid var(--yunai-border-subtle)}h2{font-size:18px;margin:0}#close{width:36px;flex:0 0 36px;padding:0;font-size:22px;background:var(--yunai-soft)}
  .panel-body{min-height:0;overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable;padding:16px 18px}.panel-body>*:first-child{margin-top:0}
  button{border:1px solid var(--yunai-border);background:var(--yunai-soft);color:var(--yunai-text-secondary);padding:7px 11px}.primary{background:var(--yunai-primary-bg);border-color:transparent;color:var(--yunai-primary-fg)}button:hover:not(:disabled){filter:brightness(.97)}
  textarea{display:block;min-height:100px;margin-top:8px;background:var(--yunai-soft);color:var(--yunai-text)}textarea:read-only{opacity:.88}.row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:12px 0}.row>select{flex:1 1 160px;min-height:38px}.row>button{flex:0 1 auto}
  label{display:block}.hint,small{color:var(--yunai-muted);font-size:12px;line-height:1.6}.hint{margin:10px 0}#scope{margin-bottom:16px}.status{white-space:pre-wrap;margin:12px 0}.status:empty{display:none}
  .change{background:var(--yunai-soft);padding:10px;margin:8px 0;border:1px solid var(--yunai-border-subtle);border-radius:8px;overflow-wrap:anywhere}.change label{display:flex;align-items:flex-start;gap:8px}.change input{margin:4px 0 0}del{color:#f87171}ins{color:#34d399;text-decoration:none}
  .panel-footer{flex:0 0 auto;border-top:1px solid var(--yunai-border-subtle);background:var(--yunai-surface);padding:12px 18px}.panel-footer .row{margin:0}.panel-footer .hint{margin:8px 0 0}.panel-footer button{flex:1 1 150px}
  @media(max-width:380px){.panel-heading{padding:12px 14px}.panel-body{padding:14px}.panel-footer{padding:10px 14px}.panel-footer button{flex:1 1 120px;font-size:13px}}
  @media(max-height:540px){.panel-heading{padding-block:8px}.panel-body{padding-block:12px}.panel-footer{padding-block:8px}.panel-footer .hint{margin-top:6px;line-height:1.5}}
  </style>
  <section class="panel" role="dialog" aria-label="页内改写"><header class="panel-heading"><h2>页内改写</h2><button id="close" aria-label="关闭改写">×</button></header><div class="panel-body"><p class="hint">① 选择范围　② 预览建议　③ 采纳或撤回</p>
  <label>原字段（可选中片段缩小范围）<textarea id="original" readonly></textarea></label><div class="row"><button id="range">仅改写上方选中片段</button><button id="whole">改写整个字段</button></div><p id="scope" class="hint"></p>
  <div class="row"><select id="tone" aria-label="改写方式"><option>表达更清晰</option><option>精简措辞</option><option>正式工作语气</option><option>修正错别字</option></select><button id="generate" class="primary">生成建议</button><button id="cancel" hidden>停止生成</button></div>
  <p id="service" class="hint"></p><label>修改建议（可直接编辑）<textarea id="candidate" maxlength="12000" placeholder="生成建议，或粘贴你希望使用的文字"></textarea></label><div class="row"><button id="diff">逐处选择修改</button></div><div id="changes"></div><p id="status" class="status" role="status"></p></div>
  <footer class="panel-footer"><div class="row"><button id="apply" class="primary" disabled>采纳预览结果</button><button id="undo" disabled>撤回本次回填</button></div><p class="hint">只回填此字段，不会点击页面提交。离开页面或关闭面板后撤回记录消失。</p></footer></section>`;
  const query = <T extends Element>(id: string): T => {
    const element = shadow.querySelector<T>("#" + id);
    if (!element) throw new Error("页内改写面板缺少控件：" + id);
    return element;
  };
  const original = query<HTMLTextAreaElement>("original"), candidate = query<HTMLTextAreaElement>("candidate"), apply = query<HTMLButtonElement>("apply"), undoButton = query<HTMLButtonElement>("undo");
  original.value = snapshot.original;
  let port: chrome.runtime.Port | undefined, streaming = false, undone: EditUndo | undefined, changes: TextChange[] | undefined;
  const status = (text: string) => { query("status").textContent = text; };
  const rangeText = () => snapshot.original.slice(snapshot.start, snapshot.end);
  const scope = () => { query("scope").textContent = `当前范围：${snapshot.start === 0 && snapshot.end === snapshot.original.length ? "整个字段" : "选中片段"}，${snapshot.end - snapshot.start} 字`; };
  const busy = (value: boolean) => { streaming = value; query<HTMLButtonElement>("generate").disabled = value; query<HTMLButtonElement>("range").disabled = value; query<HTMLButtonElement>("whole").disabled = value; candidate.readOnly = value; query<HTMLButtonElement>("cancel").hidden = !value; apply.disabled = value || !candidate.value || candidate.value === rangeText(); shadow.querySelectorAll<HTMLInputElement>(".change input").forEach(check=>check.disabled=value); query<HTMLButtonElement>("diff").disabled = value; };
  const disconnect = () => { const old = port; port = undefined; old?.disconnect(); busy(false); };
  const clearChanges = () => { changes = undefined; query("changes").replaceChildren(); };
  const onDocKeydown = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
  document.addEventListener("keydown", onDocKeydown, true);
  const close = () => { document.removeEventListener("keydown", onDocKeydown, true); disconnect(); host.remove(); closeEditor = undefined; element.focus(); };
  closeEditor = close; query<HTMLButtonElement>("close").onclick = close;
  query<HTMLButtonElement>("cancel").onclick = (event) => { if (!event.isTrusted) return; disconnect(); status("已中断回复接收，请核对已生成的建议内容。"); };
  query<HTMLButtonElement>("range").onclick = () => {
    if (original.selectionEnd <= original.selectionStart) { status("请先在上方原字段中拖选文字。"); return; }
    snapshot.start = original.selectionStart; snapshot.end = original.selectionEnd; candidate.value = ""; clearChanges(); scope(); busy(false); status("范围已更新，请重新生成建议。");
  };
  query<HTMLButtonElement>("whole").onclick = () => { snapshot.start = 0; snapshot.end = snapshot.original.length; candidate.value = ""; clearChanges(); scope(); busy(false); };
  candidate.oninput = () => { clearChanges(); busy(false); };
  query<HTMLButtonElement>("diff").onclick = () => {
    changes = textChanges(rangeText(), candidate.value); query("changes").replaceChildren();
    for (const change of changes.filter(c => c.changed)) {
      const row = document.createElement("div"), label = document.createElement("label"), check = document.createElement("input"), text = document.createElement("span"); row.className = "change"; check.type = "checkbox"; check.checked = true;
      const before = document.createElement("del"), after = document.createElement("ins"); before.textContent = change.before || "（新增）"; after.textContent = change.after || "（删除）";
      text.append(before, document.createTextNode(" → "), after); label.append(check, text); row.append(label); query("changes").append(row);
      check.onchange = () => { change.accepted = check.checked; candidate.value = acceptedText(changes!); busy(false); };
    }
    if (!changes.some(c => c.changed)) status("建议和原文一致，无需回填。");
  };
  query<HTMLButtonElement>("generate").onclick = (event) => {
    if (!event.isTrusted) return;
    const selectedTone = query<HTMLSelectElement>("tone").value;
    if (!ALLOWED_TONES.has(selectedTone)) { status("不支持的改写语气。"); return; }
    disconnect(); clearChanges(); candidate.value = ""; busy(true); status("正在生成，仅发送当前选定范围…");
    try {
      const current = chrome.runtime.connect({ name: "yunai:streamAction" }); port = current;
      current.onMessage.addListener((message: AIStreamPortMessage) => {
        if (port !== current) return;
        if (message.type === "chunk") { candidate.value += message.content; if (candidate.value.length > 12000) { disconnect(); candidate.value = candidate.value.slice(0,12000); status("建议过长，已停止；请核对后再采纳。"); } }
        if (message.type === "replace") { candidate.value = message.content.slice(0, 12000); }
        if (message.type === "done" || message.type === "stopped") { disconnect(); status("建议已就绪，请核对文字和业务事实后采纳。"); }
        if (message.type === "error") { disconnect(); status(message.error); }
      });
      current.onDisconnect.addListener(() => { if (port === current) { port = undefined; busy(false); status("生成连接已结束，请核对已收到的内容。"); } });
      current.postMessage({ action: "custom", selectedText: rangeText(), promptContext: { title: document.title, domain: location.hostname, source: "页面输入框" }, userQuestion: `请对选中文字进行改写，要求：${selectedTone}。保留原有事实、编号和含义，只输出改写后的正文，不输出解释、标题、Markdown 代码围栏。` });
    } catch (error) { disconnect(); status(String(error)); }
  };
  apply.onclick = (event) => {
    if (!event.isTrusted || streaming || !candidate.value) return;
    try {
      undone = applyEdit(snapshot, candidate.value);
      snapshot = captureEdit(element);
      original.value = snapshot.original;
      clearChanges();
      scope();
      busy(false);
      undoButton.disabled = false;
      status("已回填，请在原页面核对后自行提交；也可继续调整建议再次回填。");
    }
    catch (error) { status(String((error as Error).message)); }
  };
  undoButton.onclick = (event) => {
    if (!event.isTrusted || !undone) return;
    try {
      undoEdit(undone);
      undone = undefined;
      snapshot = captureEdit(element);
      original.value = snapshot.original;
      scope();
      undoButton.disabled = true;
      busy(false);
      status("已撤回，恢复回填前的文字。");
    }
    catch (error) { status(String((error as Error).message)); }
  };
  void readServiceSummaryLabel().then(label => { query("service").textContent = `当前服务：${label}。仅在点击生成时发送选定文字；数据去向取决于服务部署。`; });
  scope(); mountPageTool(host); query<HTMLButtonElement>("generate").focus();
}
export function initializeInlineEdit(): void {
  chrome.runtime.onMessage.addListener((message, _sender, reply) => {
    if (message?.type === "yunai:inline:stopPick") { cancelPicker(); reply({ok:true}); return false; }
    if (message?.type !== "yunai:inline:pick") return false;
    void readExcludedDomains().then(excludedDomains => {
      if (isDomainExcluded(location.hostname, excludedDomains)) throw new Error("站点已排除");
      const choose = (instruction: string) => pickElement(instruction, element => {
        try { showInlineEditor(element); void chrome.runtime.sendMessage({type:"yunai:inline:picked"}); } catch (error) { choose((error as Error).message); }
      });
      choose("点击要改写的文本输入框，随后预览并决定是否回填"); reply({ ok: true });
    }).catch(error => reply({ ok: false, error: String(error) }));
    return true;
  });
  chrome.storage.onChanged.addListener(changes => {
    if (changes.yunaiSettings) {
      const raw = (changes.yunaiSettings.newValue as { excludedDomains?: unknown } | undefined)?.excludedDomains;
      const excluded = Array.isArray(raw) ? normalizeExcludedDomains(raw.filter((item): item is string => typeof item === "string")) : [];
      if (isDomainExcluded(location.hostname, excluded)) { closeEditor?.(); cancelPicker(); }
    }
  });
}
