(async () => {
  const root = document.querySelector("main, article, [role='main']") || document.body;
  if (!root) return { ok: false, message: "当前页面没有可统计的正文。" };
  const clone = root.cloneNode(true);
  clone.querySelectorAll("script,style,nav,header,footer,noscript,[data-yunai-reading-progress],[data-yunai-change-watch]").forEach((node) => node.remove());
  const text = (clone.textContent || "").replace(/\s+/g, " ").trim();
  if (!text) return { ok: false, message: "当前页面没有可统计的正文。" };
  const chinese = (text.match(/[\u4e00-\u9fff]/g) || []).length;
  const englishWords = (text.match(/[A-Za-z]+(?:['-][A-Za-z]+)*/g) || []).length;
  const paragraphs = [...clone.querySelectorAll("p, li, blockquote, pre")].filter((node) => node.textContent.trim()).length || (text ? 1 : 0);
  const minutes = chinese / 300;
  const readingTime = minutes >= 1 ? `${Math.round(minutes)} 分钟` : `${Math.max(1, Math.round(minutes * 60))} 秒`;
  return { ok: true, message: `正文统计：中文字符 ${chinese} 个；英文词 ${englishWords} 个；段落 ${paragraphs} 个；预计阅读约 ${readingTime}（中文按 300 字/分钟）。` };
})();
