(async () => {
  const rawTitle = (document.title || "").trim();
  if (!rawTitle) return { ok: false, message: "当前页面没有可用标题。" };
  const slug = rawTitle
    .toLowerCase()
    .replace(/[\s\u3000]+/g, "-")
    .replace(/[^a-z0-9\u4e00-\u9fff-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  if (!slug) return { ok: false, message: "标题无法转换为有效文件名。" };
  const domain = (location.hostname || "").replace(/^www\./, "").replace(/\./g, "-").slice(0, 40);
  const filename = domain ? `${slug}-${domain}` : slug;
  return { ok: true, message: `建议文件名：${filename}` };
})();
