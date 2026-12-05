import { FRONTEND_CODE_EXTENSIONS, LEGACY_FILENAME_ONLY_EXTENSIONS, TEXT_LIKE_EXTENSIONS } from "../shared/navigationSearch";

const MAX_FILE_SIZE_FOR_TEXT_EXTRACTION = 8 * 1024 * 1024;
const TEXT_EXTRACTABLE_EXTENSION_SET = new Set<string>([...TEXT_LIKE_EXTENSIONS, ...FRONTEND_CODE_EXTENSIONS]);
const LEGACY_FILENAME_ONLY_EXTENSION_SET = new Set<string>(LEGACY_FILENAME_ONLY_EXTENSIONS);

export async function extractDocumentText(file: File, extension: string): Promise<string> {
  if (file.size > MAX_FILE_SIZE_FOR_TEXT_EXTRACTION || LEGACY_FILENAME_ONLY_EXTENSION_SET.has(extension)) {
    return "";
  }

  try {
    if (TEXT_EXTRACTABLE_EXTENSION_SET.has(extension)) {
      const text = await file.text();
      return extension === ".rtf" ? stripRtfText(text) : text;
    }

    if (extension === ".docx") {
      const mammoth = await import("mammoth");
      const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      return result.value;
    }

    if (extension === ".pptx") {
      return await extractPptxText(await file.arrayBuffer());
    }

    if (extension === ".pdf") {
      return await extractPdfText(await file.arrayBuffer());
    }
  } catch {
    return "";
  }

  return "";
}

const MAX_EXTRACTED_TEXT_CHARS = 5200;

async function extractPptxText(arrayBuffer: ArrayBuffer): Promise<string> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(arrayBuffer);
  const slideFiles = Object.values(zip.files)
    .filter((file) => /^ppt\/slides\/slide\d+\.xml$/i.test(file.name))
    .sort((first, second) => getSlideNumber(first.name) - getSlideNumber(second.name));
  const parser = new DOMParser();
  const texts: string[] = [];
  let charCount = 0;

  for (const file of slideFiles) {
    const xml = await file.async("text");
    const document = parser.parseFromString(xml, "application/xml");
    const nodes = Array.from(document.getElementsByTagName("*")).filter((node) => node.localName === "t");
    for (const node of nodes) {
      const part = node.textContent ?? "";
      if (!part) continue;
      texts.push(part);
      charCount += part.length + 1;
    }
    if (charCount >= MAX_EXTRACTED_TEXT_CHARS) break;
  }

  return texts.join("\n");
}

let sharedPdfWorker: { destroy?: () => void } | null = null;
let sharedPdfWorkerTimer = 0;

async function extractPdfText(arrayBuffer: ArrayBuffer): Promise<string> {
  const [pdfjsLib, workerModule] = await Promise.all([
    import("pdfjs-dist/legacy/build/pdf.mjs"),
    import("pdfjs-dist/legacy/build/pdf.worker.mjs?url")
  ]);
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;
  if (!sharedPdfWorker && typeof pdfjsLib.PDFWorker === "function") {
    sharedPdfWorker = new pdfjsLib.PDFWorker();
  }
  window.clearTimeout(sharedPdfWorkerTimer);
  const task = pdfjsLib.getDocument({
    data: new Uint8Array(arrayBuffer),
    ...(sharedPdfWorker ? { worker: sharedPdfWorker as never } : {})
  });
  const document = await task.promise;
  const texts: string[] = [];
  let charCount = 0;

  try {
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const textContent = await page.getTextContent();
      for (const item of textContent.items) {
        const part = getPdfTextItemString(item);
        if (!part) continue;
        texts.push(part);
        charCount += part.length + 1;
      }
      page.cleanup();
      if (charCount >= MAX_EXTRACTED_TEXT_CHARS) break;
    }
  } finally {
    await document.destroy();
    sharedPdfWorkerTimer = window.setTimeout(() => {
      sharedPdfWorker?.destroy?.();
      sharedPdfWorker = null;
    }, 30_000);
  }
  return texts.join("\n");
}

function getPdfTextItemString(item: unknown): string {
  if (typeof item === "object" && item !== null && "str" in item) {
    const value = (item as { str?: unknown }).str;
    return typeof value === "string" ? value : "";
  }

  return "";
}

function getSlideNumber(path: string): number {
  const match = path.match(/slide(\d+)\.xml$/i);
  return match ? Number(match[1]) : 0;
}

function stripRtfText(text: string): string {
  return text
    .replace(/\\'[0-9a-fA-F]{2}/g, " ")
    .replace(/\\[a-zA-Z]+-?\d* ?/g, " ")
    .replace(/[{}]/g, " ")
    .replace(/\s+/g, " ");
}
