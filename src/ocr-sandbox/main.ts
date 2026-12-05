import { OEM, PSM, createWorker } from "tesseract.js";

interface SandboxOcrRequestMessage {
  type: "yunai:sandboxOcrImage";
  requestId: string;
  imageDataUrl: string;
}

interface SandboxOcrResponseMessage {
  type: "yunai:sandboxOcrResult";
  requestId: string;
  ok: boolean;
  text?: string;
  error?: string;
}

let workerPromise: ReturnType<typeof createWorker> | null = null;
let workerScriptObjectUrl = "";
let recognizeQueue: Promise<void> = Promise.resolve();
let idleTimer = 0;

const EXPECTED_PARENT_ORIGIN = new URL("/", window.location.href).origin;

window.addEventListener("message", (event: MessageEvent<unknown>) => {
  if (event.source !== window.parent || (event.origin && event.origin !== "null" && event.origin !== EXPECTED_PARENT_ORIGIN)) {
    return;
  }
  const message = event.data as Partial<SandboxOcrRequestMessage> | undefined;
  if (!message || message.type !== "yunai:sandboxOcrImage" || !message.requestId || !message.imageDataUrl) {
    return;
  }

  const requestId = message.requestId;
  const imageDataUrl = message.imageDataUrl;

  recognizeQueue = recognizeQueue
    .catch(() => undefined)
    .then(() => recognizeImage(imageDataUrl))
    .then((text) => {
      postOcrResponse({
        type: "yunai:sandboxOcrResult",
        requestId,
        ok: true,
        text
      });
    })
    .catch((error: unknown) => {
      postOcrResponse({
        type: "yunai:sandboxOcrResult",
        requestId,
        ok: false,
        error: buildOcrErrorMessage(error)
      });
    });
});

async function recognizeImage(imageDataUrl: string): Promise<string> {
  window.clearTimeout(idleTimer);
  idleTimer = 0;
  const worker = await getWorker();
  try {
    const result = await worker.recognize(imageDataUrl);
    return result.data.text.replace(/\s{3,}/g, "\n").trim();
  } finally {
    scheduleWorkerCleanup();
  }
}

async function getWorker(): ReturnType<typeof createWorker> {
  if (!workerPromise) {
    workerPromise = createWorker(["chi_sim", "eng"], OEM.LSTM_ONLY, {
      workerPath: await getWorkerScriptObjectUrl(),
      corePath: resolveExtensionUrl("ocr/core"),
      langPath: resolveExtensionUrl("ocr/lang"),
      workerBlobURL: false,
      gzip: true,
      cacheMethod: "none"
    })
      .then(async (worker) => {
        await worker.setParameters({
          tessedit_pageseg_mode: PSM.AUTO,
          preserve_interword_spaces: "1",
          user_defined_dpi: "180"
        });
        return worker;
      })
      .catch((error) => {
        workerPromise = null;
        revokeWorkerScriptObjectUrl();
        throw error;
      });
  }
  return workerPromise;
}

function scheduleWorkerCleanup(): void {
  window.clearTimeout(idleTimer);
  idleTimer = window.setTimeout(() => {
    const currentWorker = workerPromise;
    workerPromise = null;
    if (currentWorker) {
      void currentWorker.then((worker) => worker.terminate()).catch(() => undefined);
    }
    revokeWorkerScriptObjectUrl();
  }, 3 * 60 * 1000);
}

function revokeWorkerScriptObjectUrl(): void {
  if (workerScriptObjectUrl) {
    URL.revokeObjectURL(workerScriptObjectUrl);
    workerScriptObjectUrl = "";
  }
}

async function getWorkerScriptObjectUrl(): Promise<string> {
  if (workerScriptObjectUrl) {
    return workerScriptObjectUrl;
  }

  const response = await fetch(resolveExtensionUrl("ocr/worker.min.js"));
  if (!response.ok) {
    throw new Error(`OCR worker 加载失败：HTTP ${response.status}`);
  }

  const source = await response.text();
  workerScriptObjectUrl = URL.createObjectURL(new Blob([source], { type: "application/javascript" }));
  return workerScriptObjectUrl;
}

function resolveExtensionUrl(path: string): string {
  return new URL(path, window.location.href).href;
}

function postOcrResponse(message: SandboxOcrResponseMessage): void {
  window.parent.postMessage(message, EXPECTED_PARENT_ORIGIN.startsWith("chrome-extension:") ? EXPECTED_PARENT_ORIGIN : "*");
}

function buildOcrErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error || "未知错误");
  return `OCR 识别失败：${message}`;
}
