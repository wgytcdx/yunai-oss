import { HELP_KEY, helpApplies, type SiteHelp } from "../shared/siteHelp";
import { isDomainExcluded, readExcludedDomains } from "../shared/domainExclusion";
import { resolveTarget, visible } from "../shared/domTargets";
import { cancelPicker, pickElement } from "./picker";
import { mountPageTool, pageToolStyles } from "./ui";
import { fitSurface } from "../shared/viewport";
export function initializeSiteHelp(): void {
  let host: HTMLElement | undefined, shadowRootRef: ShadowRoot | undefined, timer = 0, rafId = 0, entries: SiteHelp[] = [], enabled = true, listening = false;
  let anchors: Array<{ entry: SiteHelp; element: HTMLElement; button: HTMLButtonElement }> = [];
  let openId: string | undefined;
  const observer = new MutationObserver(records => {
    if (records.every(r => (r.target instanceof Element ? r.target : r.target.parentElement)?.closest("[data-yunai-tool],#yunai-extension-root"))) return;
    window.clearTimeout(timer); timer = window.setTimeout(render, 250);
  });
  function closeOpenTip() {
    if (!openId || !shadowRootRef) return;
    openId = undefined;
    shadowRootRef.querySelector(".tip")?.remove();
  }
  function onDocPointerDown(event: PointerEvent) {
    if (!openId || !host) return;
    if (!event.composedPath().includes(host)) closeOpenTip();
  }
  function onDocKeydown(event: KeyboardEvent) {
    if (event.key === "Escape" && openId) closeOpenTip();
  }
  function syncListeners(active: boolean) {
    if (active === listening) return;
    listening = active;
    if (active) {
      window.addEventListener("scroll", layout, true);
      window.addEventListener("resize", layout);
      document.addEventListener("pointerdown", onDocPointerDown, true);
      document.addEventListener("keydown", onDocKeydown, true);
    } else {
      window.removeEventListener("scroll", layout, true);
      window.removeEventListener("resize", layout);
      document.removeEventListener("pointerdown", onDocPointerDown, true);
      document.removeEventListener("keydown", onDocKeydown, true);
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }
  }
  async function load() {
    enabled = !isDomainExcluded(location.hostname, await readExcludedDomains());
    entries = ((await chrome.storage.local.get(HELP_KEY))[HELP_KEY] || []).filter((entry: SiteHelp) => {
      try { return entry.enabled && new URL(entry.page).origin === location.origin; } catch { return false; }
    });
    const active = enabled && entries.length > 0;
    observer.disconnect();
    syncListeners(active);
    if (active) observer.observe(document.body || document.documentElement, { childList: true, subtree: true, characterData: true });
    render();
  }
  function placeMarker(button: HTMLButtonElement, rect: DOMRect) {
    const outOfViewport = rect.bottom < 0 || rect.top > innerHeight;
    button.hidden = outOfViewport;
    if (outOfViewport) return;
    button.style.left = Math.max(4, Math.min(document.documentElement.clientWidth - 28, rect.right + 3)) + "px";
    button.style.top = Math.max(4, Math.min(innerHeight - 28, rect.top)) + "px";
  }
  function positionTip(tip: HTMLElement, rect: DOMRect) {
    if (!host) return;
    const reserved = parseFloat(host.style.getPropertyValue("--yunai-toolbar-space")) || 0;
    const point = fitSurface(rect, tip.getBoundingClientRect(), { width: document.documentElement.clientWidth, height: innerHeight - reserved });
    tip.style.left = point.left + "px"; tip.style.top = point.top + "px";
  }
  function reposition() {
    if (!shadowRootRef || !anchors.length) return;
    let needsRebuild = false;
    for (const anchor of anchors) {
      if (!anchor.element.isConnected) {
        anchor.button.hidden = true;
        needsRebuild = true;
        continue;
      }
      placeMarker(anchor.button, anchor.element.getBoundingClientRect());
    }
    const tip = shadowRootRef.querySelector<HTMLElement>(".tip");
    const openAnchor = openId ? anchors.find(item => item.entry.id === openId) : undefined;
    if (tip && openAnchor?.element.isConnected) {
      positionTip(tip, openAnchor.element.getBoundingClientRect());
    }
    if (needsRebuild) {
      window.clearTimeout(timer);
      timer = window.setTimeout(render, 120);
    }
  }
  function render() {
    const scroll = shadowRootRef?.querySelector(".tip-body")?.scrollTop || 0;
    const restoreFocus = !!shadowRootRef?.activeElement;
    host?.remove(); host = undefined; shadowRootRef = undefined; anchors = [];
    if (!enabled || !entries.length) return;
    host = document.createElement("div"); host.dataset.yunaiTool = "help"; const shadow = host.attachShadow({ mode: "closed" }); shadowRootRef = shadow;
    shadow.innerHTML = `<style>${pageToolStyles}
      .marker{position:fixed;z-index:2147483645;width:24px;height:24px;min-height:24px;border:1px solid var(--yunai-primary-border);border-radius:50%;background:var(--yunai-primary-soft);color:var(--yunai-primary);font:bold 14px var(--yunai-font-sans);padding:0;box-shadow:0 1px 5px #0003}
      .marker[hidden]{display:none}
      .tip{position:fixed;z-index:2147483646;display:flex;flex-direction:column;width:352px;max-width:calc(100% - 24px);max-height:calc(100dvh - 24px - var(--yunai-toolbar-space,0px));overflow:hidden;background:var(--yunai-surface);color:var(--yunai-text);border:1px solid var(--yunai-border);border-radius:12px;box-shadow:0 8px 30px #0005;font:14px/1.65 var(--yunai-font-sans)}
      .tip-head{display:flex;flex:0 0 auto;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border-bottom:1px solid var(--yunai-border-subtle)}.tip-head strong{min-width:0}.tip-head button{width:32px;min-height:32px;flex:0 0 32px;border:0;background:var(--yunai-soft);color:var(--yunai-text-secondary);font-size:20px;padding:0}
      .tip-body{min-height:0;overflow:auto;overscroll-behavior:contain;padding:14px;white-space:pre-wrap;overflow-wrap:anywhere}.tip small{display:block;color:var(--yunai-muted);margin-top:12px}
    </style>`;
    for (const entry of entries) {
      if (!helpApplies(entry, location.href)) continue;
      let element: HTMLElement;
      try { element = resolveTarget(entry.target, true); if (!visible(element)) continue; } catch { continue; }
      const rect = element.getBoundingClientRect();
      const button = document.createElement("button"); button.className = "marker"; button.textContent = "?";
      button.setAttribute("aria-label", entry.title + " · 查看说明");
      placeMarker(button, rect);
      anchors.push({ entry, element, button });
      const show = (focus = true) => {
        openId = entry.id;
        shadow.querySelector(".tip")?.remove(); const tip = document.createElement("aside"); tip.className = "tip"; tip.setAttribute("role","dialog"); tip.setAttribute("aria-label",entry.title);
        const close = document.createElement("button"); close.textContent = "×"; close.setAttribute("aria-label","关闭说明"); close.onclick = () => { openId = undefined; tip.remove(); button.focus(); };
        const title = document.createElement("strong"); title.textContent = entry.title;
        const heading = document.createElement("header"); heading.className = "tip-head"; heading.append(title,close);
        const body = document.createElement("div"); body.className = "tip-body"; body.textContent = entry.body;
        const meta = document.createElement("small"); meta.textContent = (entry.source === "organization" ? "管理员说明" : "个人说明") + " · " + (entry.author || "未署名") + " · v" + entry.version;
        body.append(meta); tip.append(heading,body);
        tip.onkeydown = event => { if(event.key === "Escape") close.click(); }; shadow.append(tip);
        const currentRect = element.getBoundingClientRect();
        if (host!.isConnected) positionTip(tip, currentRect);
        else requestAnimationFrame(() => { if (tip.isConnected) positionTip(tip, element.getBoundingClientRect()); });
        body.scrollTop = focus ? 0 : scroll; if (focus || restoreFocus) close.focus({ preventScroll: true });
      };
      button.onclick = () => show(); shadow.append(button);
      if (openId === entry.id) show(false);
    }
    host.addEventListener("yunai:layout", () => {
      const tip = shadow.querySelector<HTMLElement>(".tip"), anchor = anchors.find(item => item.entry.id === openId);
      if (tip && anchor) positionTip(tip, anchor.element.getBoundingClientRect());
    });
    mountPageTool(host);
  }
  const layout = (event: Event) => {
    if (host && event.composedPath().includes(host)) return;
    if (rafId) return;
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      reposition();
    });
  };
  window.addEventListener("hashchange",() => void load());
  chrome.storage.onChanged.addListener((changes,area) => { if(area === "local" && (changes[HELP_KEY] || changes.yunaiSettings)) void load(); });
  chrome.runtime.onMessage.addListener((message,_sender,reply) => {
    if (!message?.type?.startsWith("yunai:help:")) return false;
    if(message.type === "yunai:help:reload") { void load(); reply({ok:true}); return false; }
    if (!enabled) { reply({ok:false,error:"站点已排除"}); return false; }
    if(message.type === "yunai:help:pick") pickElement("点击需要添加小问号的控件或文字",(_element,target) => {
      void chrome.runtime.sendMessage({type:"yunai:help:picked",payload:{target}});
    });
    if(message.type === "yunai:help:stop") cancelPicker();
    if(message.type === "yunai:help:preview") { render(); reply({ok:true,matched:anchors.map(a=>a.entry.id),missing:entries.filter(e=>helpApplies(e,location.href)&&!anchors.some(a=>a.entry.id===e.id)).map(e=>e.title)}); return false; }
    reply({ok:true}); return false;
  });
  void load();
}
