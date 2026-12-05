// 内网功能 15：页面引用与代码块提取
// 内网规范文档的 blockquote、Git 提交说明里的代码块，常需要在追问时被引用。
// 从已采集/页面 HTML 文本中抽取引用块与代码块，生成可引用的清单。
export interface ExtractedQuote {
  kind: "blockquote" | "code";
  content: string;
}

const FENCE = /^```([\w-]*)\s*$/u;

export function extractQuotes(text: string): ExtractedQuote[] {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const quotes: ExtractedQuote[] = [];
  const quoteBuffer: string[] = [];
  let inCode = false;
  const codeBuffer: string[] = [];

  const flushQuote = () => {
    if (quoteBuffer.length) {
      const content = quoteBuffer.join("\n").trim();
      if (content) quotes.push({ kind: "blockquote", content });
      quoteBuffer.length = 0;
    }
  };

  for (const rawLine of lines) {
    const line = rawLine;
    if (inCode) {
      if (FENCE.test(line.trim())) {
        inCode = false;
        const content = codeBuffer.join("\n").trim();
        if (content) quotes.push({ kind: "code", content });
        codeBuffer.length = 0;
      } else {
        codeBuffer.push(line);
      }
      continue;
    }
    if (FENCE.test(line.trim())) {
      flushQuote();
      inCode = true;
      continue;
    }
    const quoteMatch = line.match(/^\s*>\s?(.*)$/u);
    if (quoteMatch) {
      quoteBuffer.push(quoteMatch[1]);
    } else {
      flushQuote();
    }
  }
  flushQuote();
  return quotes;
}

export function summarizeQuotes(quotes: ExtractedQuote[]): string {
  const blocks = quotes.filter((q) => q.kind === "blockquote").length;
  const codes = quotes.filter((q) => q.kind === "code").length;
  return `引用 ${blocks} 处，代码块 ${codes} 处。`;
}
