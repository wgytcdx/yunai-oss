import { normalizeObservedText, replayRisk, type PageTarget, type ReplayStep } from "./pageTools";

export function elementLabel(element: Element): string {
  const isField = element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement;
  const label = isField ? element.labels?.[0]?.cloneNode(true) as HTMLElement | undefined : undefined;
  // Wrapped textarea/select elements contribute their values/options to label.textContent.
  label?.querySelectorAll("input,textarea,select,button").forEach(child => child.remove());
  return normalizeObservedText(element.getAttribute("aria-label") || element.getAttribute("title") ||
    (isField ? label?.textContent || element.getAttribute("placeholder") || element.getAttribute("name") : element.textContent) || "").slice(0, 160);
}
export function describeTarget(element: Element): PageTarget {
  const selectorFor = (el: Element): string => {
    if (el.id) return "#" + CSS.escape(el.id);
    for (const attr of ["data-testid", "data-test", "name", "aria-label"]) {
      const value = el.getAttribute(attr);
      if (value) {
        const selector = el.tagName.toLowerCase() + "[" + attr + "=" + JSON.stringify(value) + "]";
        if (document.querySelectorAll(selector).length === 1) return selector;
      }
    }
    const parent = el.parentElement;
    if (!parent || el === document.body) return el.tagName.toLowerCase();
    const index = [...parent.children].filter(s => s.tagName === el.tagName).indexOf(el) + 1;
    return selectorFor(parent) + " > " + el.tagName.toLowerCase() + ":nth-of-type(" + index + ")";
  };
  return { selector: selectorFor(element), tag: element.tagName, label: elementLabel(element),
    text: normalizeObservedText(element.textContent || ""), frameUrl: location.href };
}
export function resolveTarget(target: PageTarget, requireLabel = false): HTMLElement {
  let found: Element[];
  try { found = [...document.querySelectorAll(target.selector)]; } catch { throw new Error("定位规则无效，请重新标注。"); }
  if (found.length !== 1 || found[0].tagName !== target.tag) throw new Error("目标缺失或不唯一，请重新标注。");
  const element = found[0] as HTMLElement;
  if (requireLabel && target.label && elementLabel(element) !== target.label) throw new Error("页面控件已变化，已暂停回放。");
  return element;
}
export function visible(element: Element): boolean {
  return !!(element as HTMLElement).getClientRects().length && !element.closest("[hidden],[aria-hidden='true']");
}
export function privateField(element: Element): boolean {
  return (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement) && (
    (element instanceof HTMLInputElement && ["password", "file", "hidden"].includes(element.type)) ||
    /password|one-time-code|cc-/i.test(element.getAttribute("autocomplete") || "") ||
    /密码|验证码|口令|token|secret|password|otp/i.test(element.name + element.id + element.getAttribute("aria-label")));
}
export function readTarget(target: PageTarget, identity = ""): string {
  if ([...document.querySelectorAll('input[type="password"]')].some(visible)) throw new Error("登录失效，请在原页面重新登录后恢复。");
  if (identity && !(document.body?.innerText || document.body?.textContent || "").includes(identity)) throw new Error("对象标识不匹配，请检查流程编号或重新演示。");
  const element = resolveTarget(target);
  if (!visible(element)) throw new Error("关注区域尚未显示，请重新打开或标注。");
  const text = normalizeObservedText(element.innerText || element.textContent || "");
  if (!text) throw new Error("区域没有可读取文字，可能尚未加载或采用画布渲染。");
  return text;
}
export function executeReplayStep(step: ReplayStep): void {
  const element = resolveTarget(step.target, true);
  if (!visible(element)) throw new Error("回放控件不可见。");
  if (privateField(element)) throw new Error("不会回放密码或验证码。");
  if (step.kind === "input") {
    if (!(element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) ||
      (element instanceof HTMLInputElement && !["text", "search"].includes(element.type)) ||
      !/搜索|查询|search|query/i.test(elementLabel(element) + element.getAttribute("placeholder") + element.getAttribute("name"))) {
      throw new Error("后台回放仅支持搜索/查询输入框。");
    }
    const prototype = element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(element, step.value ?? "");
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    return;
  }
  const type = element instanceof HTMLButtonElement && element.form ? element.type : element.getAttribute("type") || "";
  if (replayRisk(elementLabel(element), type)) throw new Error("此步骤可能修改业务数据，后台回放已停止。请只演示打开、查询和切换步骤。");
  if (element instanceof HTMLAnchorElement && (element.target === "_blank" || new URL(element.href).origin !== location.origin)) {
    throw new Error("请使用当前标签页内的同站点导航，跨窗口路径需要重新演示。");
  }
  element.click();
}
