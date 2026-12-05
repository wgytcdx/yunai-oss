import { describe, expect, it } from "vitest";
import { extractQuotes, summarizeQuotes } from "./pageQuotes";

describe("内网引用与代码块提取", () => {
  it("抽取引用块与代码块", () => {
    const text = ["规范说明", "> 本条款自发布之日起执行。", "> 由信息中心负责解释。", "```ts", "const a = 1;", "```"].join("\n");
    const quotes = extractQuotes(text);
    expect(quotes).toHaveLength(2);
    expect(quotes[0]).toEqual({ kind: "blockquote", content: "本条款自发布之日起执行。\n由信息中心负责解释。" });
    expect(quotes[1]).toEqual({ kind: "code", content: "const a = 1;" });
  });

  it("多段引用被分开", () => {
    const quotes = extractQuotes(["> 第一段", "普通行", "> 第二段"].join("\n"));
    expect(quotes.map((q) => q.content)).toEqual(["第一段", "第二段"]);
  });

  it("汇总引用与代码数量", () => {
    const quotes = extractQuotes(["> x", "```", "code", "```"].join("\n"));
    expect(summarizeQuotes(quotes)).toBe("引用 1 处，代码块 1 处。");
  });

  it("空文本无引用", () => {
    expect(extractQuotes("没有引用")).toEqual([]);
  });
});
