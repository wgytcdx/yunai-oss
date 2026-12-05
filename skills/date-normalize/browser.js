(async () => {
  if (!CSS.highlights || typeof Highlight === "undefined") return { ok: false, message: "当前浏览器不支持页面日期高亮。" };
  const months = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
  const pad = (value) => String(value).padStart(2, "0");
  const patterns = [
    { re: /(\d{4})年(\d{1,2})月(\d{1,2})日/g, build: (m) => [Number(m[1]), Number(m[2]), Number(m[3])] },
    { re: /(\d{4})[\/.](\d{1,2})[\/.](\d{1,2})/g, build: (m) => [Number(m[1]), Number(m[2]), Number(m[3])] },
    { re: /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g, build: (m) => [Number(m[1]), Number(m[2]), Number(m[3])] },
    { re: /\b([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/g, build: (m) => { const mon = months[m[1].slice(0, 3).toLowerCase()]; return mon ? [Number(m[3]), mon, Number(m[2])] : null; } },
    { re: /\b(\d{1,2})\s+([A-Za-z]{3,9})\.?\s+(\d{4})\b/g, build: (m) => { const mon = months[m[2].slice(0, 3).toLowerCase()]; return mon ? [Number(m[3]), mon, Number(m[1])] : null; } }
  ];
  CSS.highlights.delete("yunai-date");
  document.getElementById("yunai-date-style")?.remove();
  const root = document.querySelector("main, article, [role='main']") || document.body;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const ranges = [];
  const normalized = [];
  let node;
  let limit = 500;
  while ((node = walker.nextNode()) && limit > 0) {
    if (node.parentElement?.closest("script,style,textarea,input,button,select,[contenteditable]")) continue;
    const text = node.textContent || "";
    for (const { re, build } of patterns) {
      re.lastIndex = 0;
      let match;
      while ((match = re.exec(text)) && limit > 0) {
        const parts = build(match);
        if (!parts) continue;
        const [year, month, day] = parts;
        if (!year || month < 1 || month > 12 || day < 1 || day > 31) continue;
        const date = new Date(Date.UTC(year, month - 1, day));
        if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) continue;
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        ranges.push(range);
        normalized.push(`${year}-${pad(month)}-${pad(day)}`);
        limit -= 1;
      }
    }
  }
  if (!ranges.length) return { ok: false, message: "未识别到可规范化的日期。" };
  const style = document.createElement("style");
  style.id = "yunai-date-style";
  style.textContent = "::highlight(yunai-date){background:#dbeafe;text-decoration:underline;text-decoration-color:#2563eb}";
  document.documentElement.append(style);
  CSS.highlights.set("yunai-date", new Highlight(...ranges));
  const sample = [...new Set(normalized)].slice(0, 3).join("、");
  return { ok: true, message: `已识别并高亮 ${ranges.length} 处日期（统一格式如 ${sample}）。` };
})();
