import { boostPageText } from "./intranet/pageTextBoost";
const SKIPPED_SELECTOR = [
  "#yunai-extension-root",
  "script",
  "style",
  "noscript",
  "template",
  "iframe",
  "svg",
  "canvas",
  "form",
  "input",
  "textarea",
  "select",
  "button",
  "nav",
  "header",
  "footer",
  "aside",
  "[hidden]",
  "[aria-hidden='true']",
  "[role='navigation']",
  "[role='banner']",
  "[role='contentinfo']"
].join(",");

export function collectReadablePageText(maxLength = 64000, excludeEditable = false): string {
  const root = document.body ?? document.documentElement;
  const visibleCache = new WeakMap<Element, boolean>();
  const parts: string[] = [];
  let length = 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const text = normalizeLine(node.textContent ?? "");
      const element = node.parentElement;
      if (!text || !element || element.closest(SKIPPED_SELECTOR)
        || (excludeEditable && element.closest("[contenteditable], [role='textbox']")) || !isVisible(element, visibleCache)) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    }
  });

  while (walker.nextNode() && length < maxLength) {
    const text = normalizeLine(walker.currentNode.textContent ?? "");
    if (text) {
      parts.push(text);
      length += text.length + 1;
    }
  }

  return parts.join("\n").slice(0, maxLength).trim();
}

export function normalizeCollectedPageTexts(texts: string[], maxLength = 64000): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  let length = 0;
  for (const text of texts) {
    for (const rawLine of text.split("\n")) {
      const line = normalizeLine(rawLine);
      if (!line || seen.has(line)) {
        continue;
      }
      seen.add(line);
      parts.push(line);
      length += line.length + 1;
      if (length >= maxLength) {
        return parts.join("\n").slice(0, maxLength);
      }
    }
  }
  return parts.join("\n").trim();
}

function normalizeLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function isVisible(element: Element, cache: WeakMap<Element, boolean>): boolean {
  const cached = cache.get(element);
  if (cached !== undefined) {
    return cached;
  }
  const style = getComputedStyle(element);
  const visible = style.display !== "none" && style.visibility !== "hidden" && style.opacity !== "0"
    && (!element.parentElement || isVisible(element.parentElement, cache));
  cache.set(element, visible);
  return visible;
}

// 内网功能 13：在已采集正文上可选地去除样板行与近重复行。
// 作为独立导出，供“总结全文”等流程按需启用，不改变原有采集函数行为。
export function enhanceCollectedText(text: string): string {
  return boostPageText(text);
}
