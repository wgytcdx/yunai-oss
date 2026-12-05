(async () => {
  const images = [...document.querySelectorAll("img")];
  if (!images.length) return { ok: false, message: "当前页面没有图片。" };
  let handled = 0;
  for (const img of images) {
    let changed = false;
    if (img.getAttribute("loading") === "lazy") {
      img.setAttribute("loading", "eager");
      changed = true;
    }
    const dataSrc = img.getAttribute("data-src") || img.getAttribute("data-original");
    if (dataSrc && (!img.getAttribute("src") || img.getAttribute("src") === dataSrc)) {
      img.setAttribute("src", dataSrc);
      changed = true;
    }
    if (changed) handled += 1;
  }
  if (!handled) return { ok: true, message: `共 ${images.length} 张图片，均已是立即加载，无需处理。` };
  return { ok: true, message: `共 ${images.length} 张图片，已强制加载 ${handled} 张。` };
})();
