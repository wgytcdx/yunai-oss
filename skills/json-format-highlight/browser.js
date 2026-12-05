(async () => {
  const escapeHtml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const highlight = (json) =>
    escapeHtml(json).replace(
      /("(?:\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(?:\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g,
      (match) => {
        let cls = "yunai-json-num";
        if (/^"/.test(match)) cls = /:$/.test(match) ? "yunai-json-key" : "yunai-json-str";
        else if (/true|false|null/.test(match)) cls = "yunai-json-bool";
        return `<span class="${cls}" style="color:#0b66c3">${match}</span>`;
      }
    );
  const selection = window.getSelection ? window.getSelection().toString().trim() : "";
  const candidates = selection ? [] : [...document.querySelectorAll("pre,code")];
  const formatText = (text) => {
    try {
      const parsed = JSON.parse(text);
      return JSON.stringify(parsed, null, 2);
    } catch {
      return null;
    }
  };
  if (selection) {
    const formatted = formatText(selection);
    if (!formatted) return { ok: false, message: "选中的文本不是合法 JSON。" };
    return { ok: true, message: `已格式化选中 JSON，共 ${formatted.split("\n").length} 行。\n${formatted}` };
  }
  let formattedCount = 0;
  let lastLines = 0;
  for (const node of candidates) {
    const text = (node.textContent || "").trim();
    if (!text || !/^[[{]/.test(text)) continue;
    const formatted = formatText(text);
    if (!formatted) continue;
    node.innerHTML = highlight(formatted);
    node.setAttribute("data-yunai-json-formatted", "true");
    formattedCount += 1;
    lastLines = formatted.split("\n").length;
  }
  if (!formattedCount) return { ok: false, message: "页面中没有可解析的 JSON 代码块。" };
  return { ok: true, message: `已格式化并高亮 ${formattedCount} 个 JSON 代码块（每个 ${lastLines} 行，2 空格缩进）。` };
})();
