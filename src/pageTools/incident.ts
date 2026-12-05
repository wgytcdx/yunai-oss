import { mountPageTool, pageToolStyles } from "./ui";
import { elementLabel, privateField } from "../shared/domTargets";
import { isDomainExcluded, normalizeExcludedDomains, readExcludedDomains } from "../shared/domainExclusion";

export function initializeIncident(): void {
  let id = "", host: HTMLElement | undefined, enabled = true, listening = false;
  const call = (action: string, payload: object = {}) => chrome.runtime.sendMessage({ type: "yunai:incident:" + action, payload: { ...payload, id } });

  function onDocumentClick(event: MouseEvent): void {
    if (!enabled || !id || !event.isTrusted || !(event.target instanceof Element) || (host && event.composedPath().includes(host))) return;
    const element = event.target.closest("a,button,[role=button],[role=tab],input,select,textarea") || event.target;
    if (element.closest("[data-yunai-tool],#yunai-extension-root") || privateField(element)) return;
    const label = element.matches("input,textarea,select") ? element.getAttribute("aria-label") || element.getAttribute("name") || "输入控件" : elementLabel(element);
    void call("event", { kind: "action", text: "点击 " + element.tagName.toLowerCase() + " · " + label });
  }

  function onDocumentChange(event: Event): void {
    if (!enabled || !id || !event.isTrusted || !(event.target instanceof Element) || privateField(event.target)) return;
    if (event.target.matches("input,select,textarea")) {
      void call("event", { kind: "action", text: "修改字段 " + (event.target.getAttribute("aria-label") || event.target.getAttribute("name") || event.target.tagName) + "（不记录值）" });
    }
  }

  function attachCaptureListeners(): void {
    if (listening) return;
    listening = true;
    document.addEventListener("click", onDocumentClick, true);
    document.addEventListener("change", onDocumentChange, true);
  }

  function detachCaptureListeners(): void {
    if (!listening) return;
    listening = false;
    document.removeEventListener("click", onDocumentClick, true);
    document.removeEventListener("change", onDocumentChange, true);
  }

  const stop = () => {
    id = "";
    detachCaptureListeners();
    host?.remove();
    host = undefined;
  };

  function start(value: string): void {
    stop();
    id = value;
    attachCaptureListeners();
    if (window.top !== window) return;
    host = document.createElement("div");
    host.dataset.yunaiTool = "incident";
    const shadow = host.attachShadow({ mode: "closed" });
    shadow.innerHTML = `<style>${pageToolStyles}section{position:fixed;bottom:12px;right:12px;z-index:2147483647;display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px;width:440px;max-width:calc(100% - 24px);max-height:var(--yunai-bar-max-height,200px);overflow:hidden;border:1px solid var(--yunai-border);background:var(--yunai-surface);color:var(--yunai-text);padding:10px 12px;border-radius:12px;font:14px/1.6 var(--yunai-font-sans);box-shadow:0 12px 32px rgb(0 0 0 / 32%)}.message{min-width:0;max-height:calc(var(--yunai-bar-max-height,200px) - 22px);overflow:auto;overscroll-behavior:contain}.actions{display:grid;gap:6px}button{min-height:36px;border:0;background:var(--yunai-primary-bg);color:var(--yunai-primary-fg);font-weight:600;padding:6px 10px}small{display:block;color:var(--yunai-muted);font-size:12px;line-height:1.6;margin-top:6px}</style><section><div class="message"><span>● 正在记录故障现场</span><small role="status">只记录操作名称，不记录输入值；截图前请遮住敏感内容。</small></div><div class="actions"><button id="shot">截图当前页</button><button id="stop">停止记录</button></div></section>`;
    shadow.querySelector("#shot")!.addEventListener("click", async (event) => {
      if (!event.isTrusted) return;
      const response = await call("screenshot");
      shadow.querySelector("small")!.textContent = response.ok ? "截图已保存，可在导出前移除" : response.error;
    });
    shadow.querySelector("#stop")!.addEventListener("click", (event) => {
      if (!event.isTrusted) return;
      void call("stopCapture");
    });
    mountPageTool(host, shadow.querySelector<HTMLElement>("section")!);
  }

  window.addEventListener("message", event => {
    if (!enabled || !id || event.source !== window || event.origin !== location.origin || event.data?.type !== "yunai:incident:diagnostic" || event.data.sessionId !== id || typeof event.data.text !== "string") return;
    void call("event", { kind: "error", text: event.data.text.slice(0, 3000) });
  });
  chrome.runtime.onMessage.addListener((message, _sender, reply) => {
    if (message?.type === "yunai:incident:start") { if (enabled) start(message.id); reply({ ok: enabled }); return false; }
    if (message?.type === "yunai:incident:stop") { stop(); reply({ ok: true }); return false; }
    return false;
  });
  chrome.storage.onChanged.addListener(changes => {
    if (changes.yunaiSettings) {
      const raw = (changes.yunaiSettings.newValue as { excludedDomains?: unknown } | undefined)?.excludedDomains;
      const excluded = Array.isArray(raw) ? normalizeExcludedDomains(raw.filter((item): item is string => typeof item === "string")) : [];
      enabled = !isDomainExcluded(location.hostname, excluded);
      if (!enabled) stop();
    }
  });
  if (window.top === window) {
    void readExcludedDomains().then(async excludedDomains => {
      enabled = !isDomainExcluded(location.hostname, excludedDomains);
      if (!enabled) return;
      const response = await call("hello").catch(() => null);
      if (response?.result?.id) start(response.result.id);
    });
  } else {
    void readExcludedDomains().then(excludedDomains => {
      enabled = !isDomainExcluded(location.hostname, excludedDomains);
    });
  }
}
