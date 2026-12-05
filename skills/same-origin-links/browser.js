(async () => {
  const links = new Map();
  for (const anchor of document.querySelectorAll("a[href]")) {
    try {
      const url = new URL(anchor.href, location.href);
      if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) continue;
      url.hash = "";
      if (!links.has(url.href)) links.set(url.href, (anchor.textContent || "").replace(/\s+/g, " ").trim() || url.pathname);
    } catch { /* 忽略无效链接 */ }
  }
  if (!links.size) return { ok: false, message: "当前页面没有同站链接。" };
  const content = [...links].map(([url, title]) => `${title}\t${url}`).join("\n");
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `站内链接-${location.hostname}.txt`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return { ok: true, message: `已整理并下载 ${links.size} 条同站链接。` };
})();
