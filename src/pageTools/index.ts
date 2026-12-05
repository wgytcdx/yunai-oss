import { mountPageTool, pageToolStyles, toolBarStyles } from "./ui";
import { isDomainExcluded, normalizeExcludedDomains, readExcludedDomains } from "../shared/domainExclusion";
import { initializeSiteHelp } from "./siteHelp";
import { initializeFieldTransfer } from "./fieldTransfer";
import { cancelPicker } from "./picker";
import { initializeInlineEdit } from "./inlineEdit";
import { initializeIncident } from "./incident";
import { describeTarget, elementLabel, executeReplayStep, privateField, readTarget, resolveTarget, visible } from "../shared/domTargets";
import { type PageMonitor, type PageTarget, type ReplayStep } from "../shared/pageTools";

const guard = window as Window & { __yunaiPageTools?: boolean };
if (!guard.__yunaiPageTools) { guard.__yunaiPageTools = true; void initialize(); }
async function initialize(): Promise<void> {
  initializeSiteHelp();
  initializeIncident();
  initializeInlineEdit();
  initializeFieldTransfer();
  let enabled = false;
  const excludedDomains = await readExcludedDomains();
  enabled = !isDomainExcluded(location.hostname, excludedDomains);
  let recording = false, picking = false;
  let host: HTMLElement | null = null;
  let hovered: HTMLElement | null = null, priorOutline = "";
  let monitors: PageMonitor[] = [], observeTimer = 0, observer: MutationObserver | undefined;
  const call = (action: string, payload: unknown = {}) => chrome.runtime.sendMessage({ type: "yunai:tools:" + action, payload });
  const clearHover = () => { if (hovered) hovered.style.outline = priorOutline; hovered = null; };
  const stop = () => { recording = picking = false; clearHover(); host?.remove(); host = null; };
  function banner(text: string, select = false): void {
    if (window.top !== window) return;
    host?.remove(); host = document.createElement("div"); host.dataset.yunaiTool = "true";
    const shadow = host.attachShadow({ mode: "closed" });
    shadow.innerHTML = `<style>${pageToolStyles}${toolBarStyles}</style><section class="bar" role="status"><span></span></section>`;
    const section = shadow.querySelector("section")!; section.querySelector("span")!.textContent = text;
    const actions = document.createElement("div"); actions.className = "bar-actions";
    if (select) { const button = document.createElement("button"); button.textContent = "选取关注区域"; button.title = "已到达目标，开始选取需要关注的区域";
      button.onclick = (event) => { if (!event.isTrusted) return; void call("select"); }; actions.append(button); }
    const cancel = document.createElement("button"); cancel.textContent = "取消";
    cancel.onclick = (event) => { if (!event.isTrusted) return; stop(); void call("cancel"); }; actions.append(cancel); section.append(actions); mountPageTool(host, section);
  }
  function startPick(): void { picking = true; recording = false; banner("点击要关注的文字区域 · Esc 取消"); }
  async function refresh(): Promise<void> {
    observer?.disconnect(); monitors = []; window.clearTimeout(observeTimer);
    if (!enabled) { stop(); return; }
    const response = await call("hello").catch(() => null);
    if (!response?.ok) return;
    if (response.result.draft?.recording) { recording = true; banner("演示中：只记录打开、查询、切换步骤；不要提交业务", true); }
    monitors = response.result.monitors || [];
    if (!monitors.length) return;
    const inspect = async () => {
      await Promise.all(monitors.map(async monitor => {
        try {
          const first = readTarget(monitor.target, monitor.identity);
          await new Promise(resolve => setTimeout(resolve, 400));
          const second = readTarget(monitor.target, monitor.identity);
          if (first === second) await call("observed", { id: monitor.id, text: second });
        } catch (error) { await call("observed", { id: monitor.id, error: error instanceof Error ? error.message : "读取失败" }); }
      }));
    };
    observer = new MutationObserver(records => {
      if (records.every(r => (r.target instanceof Element ? r.target : r.target.parentElement)?.closest("[data-yunai-tool],#yunai-extension-root"))) return;
      window.clearTimeout(observeTimer); observeTimer = window.setTimeout(() => void inspect(), 1200);
    });
    observer.observe(document.body || document.documentElement, { childList: true, subtree: true, characterData: true });
  }
  document.addEventListener("pointerover", event => {
    if (!enabled || !picking || !(event.target instanceof HTMLElement) || event.target.closest("[data-yunai-tool],#yunai-extension-root")) return;
    clearHover(); hovered = event.target; priorOutline = hovered.style.outline; hovered.style.outline = "2px solid #3e5ce6";
  }, true);
  document.addEventListener("click", event => {
    if (!enabled || !(event.target instanceof HTMLElement) || event.composedPath().includes(host!)) return;
    if (picking) {
      event.preventDefault(); event.stopImmediatePropagation(); const element = event.target; clearHover();
      if (element.closest("[data-yunai-tool],#yunai-extension-root") || privateField(element)) return;
      const target = describeTarget(element); if (!target.text) { banner("请选择包含文字的状态或文档区域"); return; }
      stop(); void call("picked", { target, text: target.text }); return;
    }
    if (!recording || !event.isTrusted) return;
    const element = event.target.closest("a,button,[role=button],[role=tab]") || event.target;
    if (privateField(element) || element.closest("[data-yunai-tool],#yunai-extension-root") || element.matches("input,textarea,select")) return;
    const step: ReplayStep = { kind: "click", target: describeTarget(element) };
    void call("record", { step });
  }, true);
  document.addEventListener("change", event => {
    const element = event.target;
    if (!enabled || !recording || !event.isTrusted || !(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) || privateField(element)) return;
    void call("record", { step: { kind: "input", target: describeTarget(element), value: element.value.slice(0, 1000) } });
  }, true);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && (recording || picking)) { stop(); void call("cancel"); }
  }, true);
  chrome.runtime.onMessage.addListener((message, _sender, reply) => {
    if (!message?.type?.startsWith("yunai:page:")) return false;
    if (!enabled) { reply({ ok: false, error: "此站点已排除" }); return false; }
    try {
      if (message.type === "yunai:page:record") { cancelPicker(); recording = true; banner("演示中：请打开流程或文档，再标注关注区域", true); }
      if (message.type === "yunai:page:pick") { cancelPicker(); startPick(); }
      if (message.type === "yunai:page:stop") { cancelPicker(); stop(); }
      if (message.type === "yunai:page:refresh") void refresh();
      if (message.type === "yunai:page:ready") {
        const target = message.target as PageTarget;
        const element = resolveTarget(target, true);
        if (privateField(element)) throw new Error("不会回放密码或验证码");
        if ([...document.querySelectorAll('input[type="password"]')].some(visible)) throw new Error("登录失效，请重新登录后恢复");
        if (!visible(element)) throw new Error("控件尚未显示");
        if (!elementLabel(element) && !target.selector) throw new Error("目标不明确");
      }
      if (message.type === "yunai:page:replay") executeReplayStep(message.step);
      reply({ ok: true, text: message.type === "yunai:page:read" ? readTarget(message.target, message.identity) : undefined });
    } catch (error) { reply({ ok: false, error: error instanceof Error ? error.message : String(error) }); }
    return false;
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.yunaiSettings) {
      const raw = (changes.yunaiSettings.newValue as { excludedDomains?: unknown } | undefined)?.excludedDomains;
      const excluded = Array.isArray(raw) ? normalizeExcludedDomains(raw.filter((item): item is string => typeof item === "string")) : [];
      enabled = !isDomainExcluded(location.hostname, excluded);
      void refresh();
    }
  });
  if (window.top === window || enabled) {
    await refresh();
  }
}
