import { describe, expect, it } from "vitest";
import { parseYunaiProtocolPayload } from "./streamProtocol";

describe("parseYunaiProtocolPayload", () => {
  it("parses token chunks and pure process strings", () => {
    expect(parseYunaiProtocolPayload('data:{"process":{"type":"token","data":{"chunk":"正文"}}}')).toEqual({
      type: "content",
      content: "正文"
    });
    expect(parseYunaiProtocolPayload('{"process":"后续内容"}')).toEqual({ type: "content", content: "后续内容" });
  });

  it("recognizes status and final result events", () => {
    expect(parseYunaiProtocolPayload('{"process":{"data":{"title":"生成答案"}}}')).toEqual({ type: "thinkingDone" });
    expect(parseYunaiProtocolPayload('{"result":"ignored"}')).toEqual({ type: "final" });
  });

  it("turns service errors into exceptions", () => {
    expect(() => parseYunaiProtocolPayload('{"error":{"error_msg":"type"}}')).toThrow("type");
    expect(() => parseYunaiProtocolPayload('{"error":{"error_msg":"image data:image/png;base64,aGVsbG8= invalid"}}'))
      .toThrow("AI 服务返回错误：image [图片数据已省略] invalid");
  });

  it("bounds recursive payloads and oversized chunks", () => {
    let value: Record<string, unknown> = { content: "正文" };
    for (let index = 0; index < 40; index += 1) value = { data: value };
    expect(parseYunaiProtocolPayload(JSON.stringify(value))).toEqual({ type: "ignore" });
    const content = "x".repeat(1_000_010);
    const parsed = parseYunaiProtocolPayload(JSON.stringify({ content }));
    expect(parsed.type === "content" ? parsed.content : "").toHaveLength(1_000_000);
  });
});
