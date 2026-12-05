import { DSH_BROWSER_TEXT_LIMIT } from "../shared/dshBrowser";
import { isDomainExcluded, normalizeExcludedDomains, readExcludedDomains } from "../shared/domainExclusion";
import { collectReadablePageText } from "../shared/pageText";
import type { RuntimeMessage } from "../shared/types";

const IS_TOP_FRAME = window.top === window;
const bridgeWindow = window as Window & { __yunaiFrameBridgeLoaded__?: boolean };
let enabled = false;

if (!bridgeWindow.__yunaiFrameBridgeLoaded__) {
  bridgeWindow.__yunaiFrameBridgeLoaded__ = true;
  initializeFrameBridge();
}

function initializeFrameBridge(): void {
  void readExcludedDomains().then((excludedDomains) => {
    enabled = !isDomainExcluded(location.hostname, excludedDomains);
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local" || !changes.yunaiSettings) return;
    const raw = (changes.yunaiSettings.newValue as { excludedDomains?: unknown } | undefined)?.excludedDomains;
    const excludedDomains = Array.isArray(raw) ? normalizeExcludedDomains(raw.filter((item): item is string => typeof item === "string")) : [];
    enabled = !isDomainExcluded(location.hostname, excludedDomains);
  });

  chrome.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
    if (message.type === "yunai:dshReadPage") {
      if (!IS_TOP_FRAME || !enabled || _sender.id !== chrome.runtime.id || message.payload.expectedUrl !== location.href) {
        sendResponse({ ok: false });
      } else {
        sendResponse({ ok: true, title: document.title, text: collectReadablePageText(DSH_BROWSER_TEXT_LIMIT + 1, true) });
      }
      return false;
    }

    if (!IS_TOP_FRAME && message.type === "yunai:collectFrameText") {
      sendResponse({ ok: true, text: enabled ? collectReadablePageText() : "" });
      return false;
    }

    if (!IS_TOP_FRAME && message.type === "yunai:readSelectionFromPage") {
      if (!enabled) {
        sendResponse({ ok: true, text: "" });
        return false;
      }

      const text = readCurrentSelectionText();
      sendResponse({ ok: true, text, source: text ? "selectionApi" : undefined });
      return false;
    }

    return false;
  });

  if (!IS_TOP_FRAME) {
    let selectionTimer = 0;
    let lastSentText = "";
    const flushSelection = () => {
      selectionTimer = 0;
      if (!enabled) {
        lastSentText = "";
        return;
      }
      const selection = window.getSelection();
      const text = selection?.toString().trim() ?? "";
      if (text === lastSentText) {
        return;
      }
      lastSentText = text;
      const range = text && selection?.rangeCount ? selection.getRangeAt(0) : null;
      const rect = range?.getBoundingClientRect();
      void chrome.runtime.sendMessage({
        type: "yunai:frameSelectionChanged",
        payload: {
          text,
          rect: rect
            ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
            : undefined
        }
      } satisfies RuntimeMessage);
    };
    const reportSelection = () => {
      if (!enabled) {
        return;
      }
      window.clearTimeout(selectionTimer);
      selectionTimer = window.setTimeout(flushSelection, 80);
    };

    document.addEventListener("selectionchange", reportSelection, true);
    document.addEventListener("pointerup", reportSelection, true);
    document.addEventListener("keyup", reportSelection, true);
  }
}

function readCurrentSelectionText(): string {
  const selection = window.getSelection();
  const selectionText = selection?.toString().trim() ?? "";

  if (selectionText) {
    return selectionText;
  }

  const activeElement = getDeepActiveElement();

  if (!activeElement || !isTextSelectionElement(activeElement)) {
    return "";
  }

  const start = activeElement.selectionStart ?? 0;
  const end = activeElement.selectionEnd ?? 0;
  if (start === end) {
    return "";
  }

  return activeElement.value.slice(Math.min(start, end), Math.max(start, end)).trim();
}

function getDeepActiveElement(root: Document | ShadowRoot = document): Element | null {
  const activeElement = root.activeElement;
  const shadowRoot = activeElement?.shadowRoot;

  if (shadowRoot?.activeElement) {
    return getDeepActiveElement(shadowRoot);
  }

  return activeElement;
}

function isTextSelectionElement(element: Element): element is HTMLInputElement | HTMLTextAreaElement {
  if (element instanceof HTMLTextAreaElement) {
    return !/password|one-time-code/i.test(element.autocomplete);
  }

  if (!(element instanceof HTMLInputElement)) {
    return false;
  }

  if (/password|one-time-code/i.test(element.autocomplete)) {
    return false;
  }

  return ["", "text", "search", "url", "tel", "email"].includes(element.type);
}
