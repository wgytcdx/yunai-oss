(async () => {
  const selection = typeof window.getSelection === "function" ? window.getSelection() : null;
  const text = (selection ? selection.toString() : "").replace(/\r\n?/g, "\n").trim();
  if (!text) return { ok: false, message: "没有选中任何文字，请先选择内容。" };
  const markdown = text
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split("\n").map((line) => line.trim()).filter(Boolean);
      if (!lines.length) return "";
      if (lines.length === 1) return lines[0];
      return lines.map((line) => (line.startsWith("- ") || line.startsWith("* ") ? line.replace(/^[*]\s/, "- ") : `- ${line}`)).join("\n");
    })
    .filter(Boolean)
    .join("\n\n");
  let copied = false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(markdown);
      copied = true;
    }
  } catch (error) {
    copied = false;
  }
  return { ok: true, message: `已转换选区为 Markdown，共 ${markdown.length} 字符${copied ? "，已复制到剪贴板" : "（剪贴板不可用，已返回文本）"}。` };
})();
