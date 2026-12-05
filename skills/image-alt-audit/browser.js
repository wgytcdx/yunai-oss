(async () => {
  const images = [...document.querySelectorAll("img")];
  if (!images.length) return { ok: false, message: "当前页面没有图片。" };
  let missing = 0;
  let empty = 0;
  let filenameLike = 0;
  let good = 0;
  for (const img of images) {
    const alt = (img.getAttribute("alt") || "").trim();
    if (!img.hasAttribute("alt") && !alt) { missing += 1; continue; }
    if (!alt) { empty += 1; continue; }
    const src = (img.getAttribute("src") || "").split(/[?#]/)[0];
    const baseName = (src.split("/").pop() || "").replace(/\.[a-z0-9]+$/i, "").toLowerCase();
    const lower = alt.toLowerCase();
    if (lower === src.toLowerCase() || (baseName && lower === baseName)) { filenameLike += 1; continue; }
    good += 1;
  }
  return { ok: true, message: `共 ${images.length} 张图片：缺失 alt ${missing} 张；空 alt ${empty} 张；alt 与文件名相同 ${filenameLike} 张；正常 ${good} 张。` };
})();
