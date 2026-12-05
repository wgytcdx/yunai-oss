import { describe, expect, it } from "vitest";
import { cleanAssistantReply, isNearlyEmpty } from "./replyCleaner";

describe("内网回复清理", () => {
  it("移除思考状态行与思考前缀", () => {
    const out = cleanAssistantReply("已完成思考（用时 3 秒）\n\n结论：需求可行。");
    expect(out).toBe("结论：需求可行。");
  });

  it("统一项目符号并压缩多余空行", () => {
    const out = cleanAssistantReply("• 第一点\n\n\n\n· 第二点");
    expect(out).toBe("- 第一点\n\n- 第二点");
  });

  it("去除行尾空格并折叠装饰分隔线", () => {
    const out = cleanAssistantReply("正文   \n-----   \n后续");
    expect(out).toBe("正文\n\n后续");
  });

  it("可关闭指定清理项", () => {
    const out = cleanAssistantReply("• 保留符号", { normalizeBullets: false });
    expect(out).toContain("• 保留符号");
  });

  it("识别近乎空白的回复", () => {
    expect(isNearlyEmpty("  \n\n  ")).toBe(true);
    expect(isNearlyEmpty("有内容")).toBe(false);
  });
});
