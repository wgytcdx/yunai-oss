import { describe, expect, it } from "vitest";
import { imageRecipient, imageServiceError, MAX_CONTEXT_IMAGE_BYTES, stripImageData, validateContextImage, validateImageRequest } from "./materialContext";
import { buildServiceRequest } from "./aiService";
import { mergeSettings } from "./settings";

const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=";
const settings = mergeSettings({ serviceMode: "external", demoMode: false, externalService: { format: "openai", profiles: { openai: { endpoint: "https://model.example/chat", model: "vision" } } } });
const image = { name: "材料.png", dataUrl: png, recipient: imageRecipient(settings) };

describe("image material boundaries", () => {
  it("sends the chosen image as an OpenAI content part without altering text-only requests", () => {
    const payload = { action: "custom" as const, selectedText: "这张图说明什么？" };
    const body = buildServiceRequest(settings, { ...payload, image }).body as { messages: { content: unknown }[] };
    expect(body.messages[0].content).toEqual([
      { type: "text", text: payload.selectedText }, { type: "image_url", image_url: { url: png } }
    ]);
    expect((buildServiceRequest(settings, payload).body as typeof body).messages[0].content).toBe(payload.selectedText);
  });

  it("rejects unsupported services, demo and a recipient changed after confirmation", () => {
    for (const serviceMode of ["internal", "dsh"] as const) {
      expect(() => validateImageRequest({ ...settings, serviceMode }, image)).toThrow("仅支持");
    }
    for (const format of ["anthropic", "gemini"] as const) {
      expect(() => buildServiceRequest({ ...settings, externalService: { ...settings.externalService, format } }, { action: "custom", selectedText: "问题", image })).toThrow("仅支持");
    }
    expect(() => validateImageRequest({ ...settings, demoMode: true }, image)).toThrow("离线示例");
    expect(() => validateImageRequest(settings, { ...image, recipient: "https://other.example/chat\nvision" })).toThrow("服务已变化");
    expect(imageServiceError(settings, true)).toContain("桌面配对");
  });

  it("rejects arbitrary URLs, forged MIME, invalid encoding and oversized data before transport", () => {
    for (const dataUrl of ["https://example.org/private.png", "data:image/svg+xml;base64,PHN2Zy8+", "data:image/jpeg;base64,iVBORw0KGgo=", "data:image/png;base64,@@@@", "data:image/png;base64,AAAA"]) {
      expect(() => validateContextImage({ ...image, dataUrl })).toThrow();
    }
    expect(() => validateContextImage({ ...image, dataUrl: `data:image/png;base64,${"A".repeat(Math.ceil(MAX_CONTEXT_IMAGE_BYTES / 3) * 4 + 4)}` })).toThrow("4 MB");
    expect(() => validateContextImage(image)).not.toThrow();
  });

  it("removes image bytes from nested request and error logs", () => {
    const entry = { requestBody: { messages: [{ image_url: { url: png } }] }, error: `service echoed ${png}`, responseText: "正常文字" };
    const redacted = JSON.stringify(stripImageData(entry));
    expect(redacted).not.toContain("iVBOR");
    expect(redacted).toContain("图片数据已省略");
    expect(redacted).toContain("正常文字");
    expect(entry.requestBody.messages[0].image_url.url).toBe(png);
  });

  it("keeps error punctuation and handles JSON-escaped image URLs", () => {
    expect(stripImageData(`invalid: ${png}，请换图。`)).toBe("invalid: [图片数据已省略]，请换图。");
    const escaped = JSON.stringify({ message: `invalid: ${png}` }).replaceAll("/", "\\/");
    expect(stripImageData(escaped)).toBe('{"message":"invalid: [图片数据已省略]"}');
  });
});
