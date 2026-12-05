import { mountPageTool, pageToolStyles, toolBarStyles } from "./ui";
import { describeTarget, privateField } from "../shared/domTargets";
import type { PageTarget } from "../shared/pageTools";
let stopPicker: (() => void) | undefined;
export function pickElement(instruction: string, pick: (element: HTMLElement, target: PageTarget) => void, cancel?: () => void): void {
  stopPicker?.();
  let current: HTMLElement | undefined, outline = "";
  const host = document.createElement("div"); host.dataset.yunaiTool = "picker";
  const shadow = host.attachShadow({ mode: "closed" });
  shadow.innerHTML = `<style>${pageToolStyles}${toolBarStyles}</style><div class="bar" role="status"><span></span><button>取消</button></div>`;
  shadow.querySelector("span")!.textContent = instruction + " · Esc 取消";
  if (window.top === window) mountPageTool(host,shadow.querySelector<HTMLElement>(".bar")!);
  const clear = () => { if (current) { current.style.outline = outline; current.style.boxShadow = ""; } current = undefined; };
  const over = (event: PointerEvent) => {
    if (!(event.target instanceof HTMLElement) || event.target.closest("[data-yunai-tool],#yunai-extension-root")) return;
    clear(); current = event.target; outline = current.style.outline; current.style.outline = "2px solid #3e5ce6";
  };
  const cleanup = () => { clear(); host.remove(); document.removeEventListener("pointerover", over, true);
    document.removeEventListener("click", click, true); document.removeEventListener("keydown", key, true); stopPicker = undefined; };
  const click = (event: MouseEvent) => {
    if (!event.isTrusted || event.composedPath().includes(host)) return;
    if (!(event.target instanceof HTMLElement) || event.target.closest("[data-yunai-tool],#yunai-extension-root")) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (privateField(event.target)) { shadow.querySelector("span")!.textContent = "无法选择密码、文件或验证码字段"; return; }
    const element = event.target; cleanup(); pick(element, describeTarget(element));
  };
  const key = (event: KeyboardEvent) => { if (event.key === "Escape") { cleanup(); cancel?.(); } };
  shadow.querySelector("button")!.onclick = (event) => { if (!event.isTrusted) return; cleanup(); cancel?.(); };
  document.addEventListener("pointerover", over, true); document.addEventListener("click", click, true); document.addEventListener("keydown", key, true);
  stopPicker = cleanup;
}
export function cancelPicker(): void { stopPicker?.(); }
