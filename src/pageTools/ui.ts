import { installShadowHostTheme } from "../shared/theme";

export const pageToolStyles = `
  :host {
    all: initial;
    color-scheme: light dark;
    --yunai-font-sans: "Google Sans", "Roboto", "PingFang SC", "SF Pro Text", Inter, ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
    --yunai-bg: #f3f5fc;
    --yunai-surface: #ffffff;
    --yunai-soft: #eef1fb;
    --yunai-surface-elevated: #e1e7f8;
    --yunai-border: #d5dcf2;
    --yunai-border-subtle: #e0e6f7;
    --yunai-text: #11173a;
    --yunai-text-secondary: #222b59;
    --yunai-muted: #525b80;
    --yunai-primary: #2d5be3;
    --yunai-primary-bg: linear-gradient(135deg, #2f5de5, #6f3fe0);
    --yunai-primary-fg: #ffffff;
    --yunai-primary-soft: rgba(45, 91, 227, 0.12);
    --yunai-primary-border: rgba(45, 91, 227, 0.34);
    font-family: var(--yunai-font-sans);
  }
  :host([data-style="antigravity"][data-mode="dark"]) {
    color-scheme: dark;
    --yunai-bg: #090e1c; --yunai-surface: #10172e; --yunai-soft: #162042; --yunai-surface-elevated: #1e2b57;
    --yunai-border: #283868; --yunai-border-subtle: #1f2d56; --yunai-text: #edf1fc; --yunai-text-secondary: #dce4f7; --yunai-muted: #97a2c6;
    --yunai-primary: #75a0ff; --yunai-primary-bg: linear-gradient(135deg, #3a6cf0, #7848f0); --yunai-primary-fg: #ffffff;
    --yunai-primary-soft: rgba(117, 160, 255, 0.16); --yunai-primary-border: rgba(117, 160, 255, 0.38);
  }
  :host([data-style="codex"][data-mode="dark"]) {
    color-scheme: dark;
    --yunai-bg: #0a0a0b; --yunai-surface: #131315; --yunai-soft: #1b1b1e; --yunai-surface-elevated: #25252a;
    --yunai-border: #303036; --yunai-border-subtle: #25252b; --yunai-text: #f2f2f4; --yunai-text-secondary: #e2e2e6; --yunai-muted: #96969f;
    --yunai-primary: #3ddc97; --yunai-primary-bg: #ededef; --yunai-primary-fg: #0a0a0b;
    --yunai-primary-soft: rgba(61, 220, 151, 0.14); --yunai-primary-border: rgba(61, 220, 151, 0.36);
  }
  :host([data-style="codex"][data-mode="light"]) {
    color-scheme: light;
    --yunai-bg: #f7f7f8; --yunai-surface: #ffffff; --yunai-soft: #f0f0f2; --yunai-surface-elevated: #e6e6ea;
    --yunai-border: #dcdce2; --yunai-border-subtle: #e5e5ea; --yunai-text: #0d0d0f; --yunai-text-secondary: #202025; --yunai-muted: #595962;
    --yunai-primary: #097450; --yunai-primary-bg: #0d0d0f; --yunai-primary-fg: #ffffff;
    --yunai-primary-soft: rgba(9, 116, 80, 0.11); --yunai-primary-border: rgba(9, 116, 80, 0.30);
  }
  :host([data-style="claude"][data-mode="dark"]) {
    color-scheme: dark;
    --yunai-bg: #191613; --yunai-surface: #221e1a; --yunai-soft: #2a2520; --yunai-surface-elevated: #352f28;
    --yunai-border: #423a32; --yunai-border-subtle: #352f28; --yunai-text: #f2ebe1; --yunai-text-secondary: #e5dccf; --yunai-muted: #ada194;
    --yunai-primary: #e28768; --yunai-primary-bg: #d97757; --yunai-primary-fg: #18110d;
    --yunai-primary-soft: rgba(226, 135, 104, 0.16); --yunai-primary-border: rgba(226, 135, 104, 0.38);
  }
  :host([data-style="claude"][data-mode="light"]) {
    color-scheme: light;
    --yunai-bg: #f4efe6; --yunai-surface: #fffcf6; --yunai-soft: #f7f1e7; --yunai-surface-elevated: #ece3d5;
    --yunai-border: #ddd2c0; --yunai-border-subtle: #e7ddd0; --yunai-text: #261f19; --yunai-text-secondary: #3a3027; --yunai-muted: #685b4e;
    --yunai-primary: #a84826; --yunai-primary-bg: #b34e2b; --yunai-primary-fg: #fffcf7;
    --yunai-primary-soft: rgba(168, 72, 38, 0.11); --yunai-primary-border: rgba(168, 72, 38, 0.30);
  }
  *, *::before, *::after { box-sizing: border-box; }
  button, input, textarea, select { font: inherit; }
  button { min-height: 36px; max-width: 100%; line-height: 1.5; border-radius: 8px; cursor: pointer; touch-action: manipulation; }
  button:disabled { cursor: not-allowed; opacity: .5; }
  button:focus-visible, input:focus-visible, textarea:focus-visible, select:focus-visible, summary:focus-visible { outline: 2px solid var(--yunai-primary); outline-offset: 2px; }
  p, h2, strong, small, span, label { overflow-wrap: anywhere; }
  input, textarea, select { min-width: 0; max-width: 100%; }
  select { appearance: none; border: 1px solid var(--yunai-border); border-radius: 8px; background: var(--yunai-surface) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 16 16' fill='none'%3E%3Cpath d='m4 6 4 4 4-4' stroke='%23888888' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") right 10px center / 16px no-repeat; color: var(--yunai-text); padding: 8px 34px 8px 10px; line-height: 1.5; text-overflow: ellipsis; }
  textarea { width: 100%; border: 1px solid var(--yunai-border); border-radius: 10px; background: var(--yunai-soft); color: var(--yunai-text); padding: 10px 12px; line-height: 1.6; resize: vertical; }
  input[type="checkbox"] { width: 16px; height: 16px; flex: 0 0 16px; accent-color: var(--yunai-primary); }
  [hidden] { display: none !important; }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition: none !important; animation: none !important; } }
`;

export const toolBarStyles = `
  .bar { position: fixed; z-index: 2147483647; left: 50%; transform: translateX(-50%); bottom: 12px;
    display: grid; grid-template-columns: minmax(0,1fr) auto; align-items: center; gap: 12px; width: max-content; max-width: calc(100% - 24px);
    max-height: var(--yunai-bar-max-height, 180px); overflow: hidden; overscroll-behavior: contain;
    border: 1px solid var(--yunai-border); border-radius: 12px; background: var(--yunai-surface); color: var(--yunai-text); padding: 12px 14px;
    font: 14px/1.6 var(--yunai-font-sans); box-shadow: 0 12px 32px rgb(0 0 0 / 32%); }
  .bar > span { min-width: 0; min-height: 0; max-height: calc(var(--yunai-bar-max-height,180px) - 26px); overflow: auto; overscroll-behavior: contain; }
  .bar button { border: 1px solid transparent; background: var(--yunai-primary-bg); color: var(--yunai-primary-fg); font-weight: 600; padding: 7px 12px; }
  .bar:has(.bar-actions) { grid-template-columns: minmax(0,1fr); gap: 8px; }
  .bar:has(.bar-actions) > span { max-height: max(24px,calc(var(--yunai-bar-max-height,180px) - 74px)); }
  .bar-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
  @media (max-width: 480px) { .bar { width: calc(100% - 24px); gap: 8px; } }
`;

const surfaces = new Map<HTMLElement, HTMLElement | undefined>();
let observer: MutationObserver | undefined, resizer: ResizeObserver | undefined, queued = false;
function schedule(): void {
  if (queued) return; queued = true;
  requestAnimationFrame(() => { queued = false; layout(); });
}
function layout(): void {
  for (const [host, bar] of surfaces) if (!host.isConnected) { if (bar) resizer?.unobserve(bar); surfaces.delete(host); }
  if (!surfaces.size) { observer?.disconnect(); resizer?.disconnect(); observer = undefined; resizer = undefined; window.removeEventListener("resize", schedule); return; }
  const bars = [...surfaces].filter((entry): entry is [HTMLElement, HTMLElement] => !!entry[1])
    .sort(([a],[b]) => Number(b.dataset.yunaiTool === "incident") - Number(a.dataset.yunaiTool === "incident"));
  let bottom = 12;
  const maxHeight = Math.max(48, Math.min(200, (innerHeight * .5 - 12 * (bars.length + 1)) / Math.max(1,bars.length)));
  for (const [host, bar] of bars) {
    host.style.setProperty("--yunai-bar-max-height", maxHeight + "px");
    bar.style.bottom = bottom + "px";
    bottom += bar.getBoundingClientRect().height + 12;
  }
  for (const [host, bar] of surfaces) if (!bar) {
    const space = bars.length ? bottom + "px" : "0px";
    if (host.style.getPropertyValue("--yunai-toolbar-space") !== space) {
      host.style.setProperty("--yunai-toolbar-space", space); host.dispatchEvent(new Event("yunai:layout"));
    }
  }
}
// Only extension-owned surfaces are measured; the business page is never moved.
export function mountPageTool(host: HTMLElement, bar?: HTMLElement): void {
  installShadowHostTheme(host);
  document.documentElement.append(host); surfaces.set(host,bar);
  if (!observer) {
    observer = new MutationObserver(schedule); observer.observe(document.documentElement,{childList:true});
    resizer = new ResizeObserver(schedule); window.addEventListener("resize",schedule);
  }
  if (bar) resizer!.observe(bar);
  layout();
}
