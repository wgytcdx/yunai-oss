import type { ClipboardReadMethod, ClipboardReadResult, ClipboardRuntimeMessage, OcrImageRuntimeMessage } from "../shared/types";

interface SandboxOcrResponseMessage {
  type: "yunai:sandboxOcrResult";
  requestId: string;
  ok: boolean;
  text?: string;
  error?: string;
}

const OCR_SANDBOX_URL = chrome.runtime.getURL("ocr-sandbox.html");
const OCR_TIMEOUT_MS = 60000;
const HTML_BLOCK_TAGS = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "div",
  "dl",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "li",
  "main",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "table",
  "ul"
]);

let sandboxFramePromise: Promise<HTMLIFrameElement> | null = null;

chrome.runtime.onMessage.addListener((message: OcrImageRuntimeMessage | ClipboardRuntimeMessage, _sender, sendResponse) => {
  if (message.type === "yunai:clipboard") {
    void handleClipboardMessage(message)
      .then((response) => sendResponse(response))
      .catch((error: unknown) => {
        sendResponse({
          ok: false,
          error: error instanceof Error ? error.message : "剪贴板操作失败。"
        });
      });
    return true;
  }

  if (message.type !== "yunai:ocrImage") {
    return false;
  }

  void recognizeImage(message.payload.imageDataUrl)
    .then((text) => sendResponse({ ok: true, text }))
    .catch((error: unknown) => {
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : "OCR 识别失败。"
      });
    });

  return true;
});

async function handleClipboardMessage(message: ClipboardRuntimeMessage): Promise<ClipboardReadResult> {
  if (!navigator.clipboard) {
    throw new Error("当前浏览器不支持扩展页剪贴板访问。");
  }

  if (message.payload.action === "read") {
    return readClipboardTextRich();
  }

  await navigator.clipboard.writeText(message.payload.text);
  return { ok: true };
}

async function readClipboardTextRich(): Promise<ClipboardReadResult> {
  const errors: string[] = [];
  const typeSet = new Set<string>();

  const itemResult = await readClipboardItems(typeSet).catch((error: unknown) => {
    errors.push(formatClipboardError(error));
    return null;
  });
  if (itemResult?.text.trim()) {
    return {
      ok: true,
      text: itemResult.text.trim(),
      method: itemResult.method,
      types: Array.from(typeSet)
    };
  }

  const plainResult = await readClipboardPlainText().catch((error: unknown) => {
    errors.push(formatClipboardError(error));
    return null;
  });
  if (plainResult?.text.trim()) {
    return {
      ok: true,
      text: plainResult.text.trim(),
      method: plainResult.method,
      types: Array.from(typeSet)
    };
  }

  const pasteResult = readClipboardViaPasteFallback();
  if (pasteResult.text.trim()) {
    return {
      ok: true,
      text: pasteResult.text.trim(),
      method: pasteResult.method,
      types: Array.from(typeSet)
    };
  }

  return {
    ok: true,
    text: "",
    method: "none",
    types: Array.from(typeSet),
    error: errors.filter(Boolean).join("；")
  };
}

async function readClipboardItems(typeSet: Set<string>): Promise<{ text: string; method: ClipboardReadMethod } | null> {
  if (!navigator.clipboard.read) {
    return null;
  }

  const items = await navigator.clipboard.read();
  for (const item of items) {
    for (const type of item.types) {
      typeSet.add(type);
    }
  }

  const plainText = await readFirstClipboardType(items, "text/plain");
  if (plainText.trim()) {
    return { text: plainText, method: "clipboard.read:text/plain" };
  }

  const htmlText = await readFirstClipboardType(items, "text/html");
  const htmlPlainText = htmlText ? extractTextFromHtml(htmlText) : "";
  if (htmlPlainText.trim()) {
    return { text: htmlPlainText, method: "clipboard.read:text/html" };
  }

  for (const item of items) {
    const textType = item.types.find((type) => type.startsWith("text/"));
    if (!textType || textType === "text/plain" || textType === "text/html") {
      continue;
    }
    const text = await readClipboardBlobText(item, textType).catch(() => "");
    const normalizedText = textType === "text/rtf" ? stripRtfText(text) : text;
    if (normalizedText.trim()) {
      return { text: normalizedText, method: "clipboard.read:text" };
    }
  }

  return null;
}

async function readFirstClipboardType(items: ClipboardItem[], type: string): Promise<string> {
  for (const item of items) {
    if (!item.types.includes(type)) {
      continue;
    }
    const text = await readClipboardBlobText(item, type).catch(() => "");
    if (text.trim()) {
      return text;
    }
  }
  return "";
}

async function readClipboardBlobText(item: ClipboardItem, type: string): Promise<string> {
  const blob = await item.getType(type);
  return blob.text();
}

async function readClipboardPlainText(): Promise<{ text: string; method: ClipboardReadMethod }> {
  return { text: await navigator.clipboard.readText(), method: "clipboard.readText" };
}

function readClipboardViaPasteFallback(): { text: string; method: ClipboardReadMethod } {
  const target = document.createElement("textarea");
  target.style.position = "fixed";
  target.style.left = "-9999px";
  target.style.top = "-9999px";
  target.style.width = "1px";
  target.style.height = "1px";
  let captured = "";
  target.addEventListener("paste", (event: ClipboardEvent) => {
    event.preventDefault();
    const plain = event.clipboardData?.getData("text/plain") ?? "";
    if (plain.trim()) {
      captured = plain.trim();
      return;
    }
    const html = event.clipboardData?.getData("text/html") ?? "";
    if (html.trim()) {
      captured = extractTextFromHtml(html);
    }
  }, { once: true });
  document.body.append(target);
  target.focus();

  try {
    document.execCommand("paste");
    return { text: captured || target.value.trim(), method: "execCommand:paste" };
  } catch {
    return { text: "", method: "execCommand:paste" };
  } finally {
    target.remove();
  }
}

function extractTextFromHtml(html: string): string {
  const documentFromHtml = new DOMParser().parseFromString(html, "text/html");
  documentFromHtml.querySelectorAll("script, style, noscript").forEach((node) => node.remove());
  return normalizeClipboardText(extractTextFromNode(documentFromHtml.body));
}

function extractTextFromNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? "";
  }

  if (!(node instanceof Element)) {
    return Array.from(node.childNodes).map(extractTextFromNode).join("");
  }

  const tagName = node.tagName.toLowerCase();
  if (tagName === "br") {
    return "\n";
  }

  if (tagName === "tr") {
    return `${Array.from(node.childNodes).map(extractTextFromNode).join("").replace(/\t+$/g, "")}\n`;
  }

  if (tagName === "td" || tagName === "th") {
    return `${Array.from(node.childNodes).map(extractTextFromNode).join("").trim()}\t`;
  }

  const content = Array.from(node.childNodes).map(extractTextFromNode).join("");
  if (isHtmlBlockTag(tagName)) {
    return `\n${content.trim()}\n`;
  }

  return content;
}

function isHtmlBlockTag(tagName: string): boolean {
  return HTML_BLOCK_TAGS.has(tagName);
}

function normalizeClipboardText(text: string): string {
  return text
    .replace(/\u00a0/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function stripRtfText(text: string): string {
  return text
    .replace(/\\'[0-9a-fA-F]{2}/g, " ")
    .replace(/\\par[d]?/g, "\n")
    .replace(/\\tab/g, "\t")
    .replace(/\\[a-zA-Z]+-?\d* ?/g, "")
    .replace(/[{}]/g, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function formatClipboardError(error: unknown): string {
  if (error instanceof DOMException) {
    return `${error.name}: ${error.message}`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "";
}

async function recognizeImage(imageDataUrl: string): Promise<string> {
  const frame = await getSandboxFrame();
  const requestId = createRequestId();

  return new Promise((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      window.removeEventListener("message", onMessage);
      reject(new Error("OCR 识别超时，请稍后重试。"));
    }, OCR_TIMEOUT_MS);

    const onMessage = (event: MessageEvent<unknown>) => {
      if (event.source !== frame.contentWindow) {
        return;
      }

      const data = event.data as Partial<SandboxOcrResponseMessage> | undefined;
      if (!data || data.type !== "yunai:sandboxOcrResult" || data.requestId !== requestId) {
        return;
      }

      window.clearTimeout(timeoutId);
      window.removeEventListener("message", onMessage);

      if (data.ok) {
        resolve((data.text ?? "").trim());
        return;
      }

      reject(new Error(data.error ?? "OCR 识别失败。"));
    };

    window.addEventListener("message", onMessage);
    frame.contentWindow?.postMessage(
      {
        type: "yunai:sandboxOcrImage",
        requestId,
        imageDataUrl
      },
      "*"
    );
  });
}

function getSandboxFrame(): Promise<HTMLIFrameElement> {
  sandboxFramePromise ??= new Promise<HTMLIFrameElement>((resolve, reject) => {
    const existing = document.querySelector<HTMLIFrameElement>('iframe[data-yunai-ocr-sandbox="true"]');
    if (existing?.contentWindow) {
      resolve(existing);
      return;
    }

    const frame = document.createElement("iframe");
    frame.src = OCR_SANDBOX_URL;
    frame.dataset.yunaiOcrSandbox = "true";
    frame.style.display = "none";
    frame.addEventListener("load", () => resolve(frame), { once: true });
    frame.addEventListener("error", () => reject(new Error("OCR 沙箱页面加载失败。")), { once: true });
    document.body.append(frame);
  }).catch((error) => {
    sandboxFramePromise = null;
    throw error;
  });

  return sandboxFramePromise;
}

function createRequestId(): string {
  return `ocr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}
