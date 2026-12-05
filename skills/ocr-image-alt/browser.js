(async () => {
  const images = [...document.querySelectorAll("img")];
  if (!images.length) return { ok: false, message: "当前页面没有图片。" };
  const missing = [];
  images.forEach((img, index) => {
    const alt = (img.getAttribute("alt") || "").trim();
    if (alt) return;
    img.setAttribute("data-yunai-alt-hint", "true");
    missing.push(index + 1);
  });
  const withAlt = images.length - missing.length;
  const hint = missing.length
    ? `；无 alt 的第 ${missing.slice(0, 20).join("、")} 张已标记 data-yunai-alt-hint，如需 OCR 请用主助手截图 OCR。`
    : "；所有图片均含 alt。";
  return { ok: true, message: `共 ${images.length} 张图片，含 alt ${withAlt} 张，无 alt ${missing.length} 张${hint}` };
})();
