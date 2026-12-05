import type { AssistantContextImage, YunaiSettings } from "./types";

export const MAX_CONTEXT_IMAGE_BYTES = 4 * 1024 * 1024;
export const MAX_CONTEXT_TABS = 5;

export interface ContextTab {
  id: number;
  title: string;
  url: string;
}

export function imageRecipient(settings: YunaiSettings): string {
  const profile = settings.externalService.profiles.openai;
  return `${profile.endpoint.trim()}\n${profile.model.trim()}`;
}

export function imageServiceError(settings: YunaiSettings, desktopPaired = false): string {
  if (desktopPaired) return "图片理解暂不支持 Windows 桌面配对，请先切换为扩展独立运行。";
  if (settings.demoMode) return "图片理解需要真实模型服务，请先关闭离线示例。";
  // shortcut: 图片仅接 OpenAI 兼容格式，新增供应商需求时扩展适配器。
  if (settings.serviceMode !== "external" || settings.externalService.format !== "openai") {
    return "图片理解仅支持模型 API 的 OpenAI 兼容格式，请选择支持图片的模型。";
  }
  return "";
}

export function validateContextImage(value: unknown): asserts value is AssistantContextImage {
  if (!value || typeof value !== "object") throw new Error("图片附件无效。");
  const image = value as Partial<AssistantContextImage>;
  if (typeof image.name !== "string" || !image.name.trim() || image.name.length > 240 ||
      typeof image.recipient !== "string" || !image.recipient || typeof image.dataUrl !== "string") {
    throw new Error("图片附件无效。");
  }
  if (image.dataUrl.length > Math.ceil(MAX_CONTEXT_IMAGE_BYTES / 3) * 4 + 32) throw new Error("图片不能超过 4 MB。");
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(image.dataUrl);
  if (!match || match[2].length % 4 !== 0) throw new Error("仅支持 PNG、JPEG、WebP 图片。");
  let bytes: string;
  try { bytes = atob(match[2]); } catch { throw new Error("图片编码无效。"); }
  if (bytes.length > MAX_CONTEXT_IMAGE_BYTES) throw new Error("图片不能超过 4 MB。");
  const valid = match[1] === "png" ? bytes.startsWith("\x89PNG\r\n\x1a\n")
    : match[1] === "jpeg" ? bytes.startsWith("\xff\xd8\xff")
      : bytes.startsWith("RIFF") && bytes.slice(8, 12) === "WEBP";
  if (!valid) throw new Error("图片内容与文件格式不一致。");
}

export function validateImageRequest(settings: YunaiSettings, image?: AssistantContextImage): void {
  if (!image) return;
  validateContextImage(image);
  const error = imageServiceError(settings);
  if (error) throw new Error(error);
  if (image.recipient !== imageRecipient(settings)) throw new Error("图片接收服务已变化，请重新选图并确认发送。");
}

export async function readContextImage(file: File, recipient: string): Promise<AssistantContextImage> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) throw new Error("仅支持 PNG、JPEG、WebP 图片。");
  if (file.size > MAX_CONTEXT_IMAGE_BYTES) throw new Error("图片不能超过 4 MB。");
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("读取图片失败，请重新选择。"));
    reader.readAsDataURL(file);
  });
  const image = { name: file.name.slice(0, 240), dataUrl, recipient };
  validateContextImage(image);
  return image;
}

export function stripImageData(value: string): string;
export function stripImageData(value: unknown): unknown;
export function stripImageData(value: unknown): unknown {
  if (typeof value === "string") return value.replace(/data:image(?:\\?\/)[a-z0-9.+-]+(?:;[a-z0-9=.+-]+)*,(?:[a-z0-9+/_=%-]|\\\/)*/gi, "[图片数据已省略]");
  if (Array.isArray(value)) return value.map(stripImageData);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, stripImageData(item)]));
  return value;
}
