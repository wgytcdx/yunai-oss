(async () => {
  const root = document.querySelector("main, article, [role='main']") || document.body;
  if (!root) return { ok: false, message: "当前页面没有可导出的正文。" };
  const lines = [`# ${document.title.trim() || "未命名页面"}`, "", `来源：${location.href}`, ""];
  const nodes = root.querySelectorAll("h1,h2,h3,h4,h5,h6,p,li,blockquote,pre");
  for (const node of nodes) {
    if (node.closest("nav,header,footer,script,style,[data-yunai-pomodoro-notice]")) continue;
    if (node.matches("p") && node.closest("li,blockquote")) continue;
    const text = (node.textContent || "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    const tag = node.tagName.toLowerCase();
    if (/^h[1-6]$/.test(tag)) lines.push(`${"#".repeat(Number(tag[1]))} ${text}`, "");
    else if (tag === "li") lines.push(`- ${text}`);
    else if (tag === "blockquote") lines.push(`> ${text}`, "");
    else if (tag === "pre") lines.push("```", node.textContent.trim(), "```", "");
    else lines.push(text, "");
  }
  if (lines.length <= 4) return { ok: false, message: "当前页面没有可导出的正文。" };
  const filename = `${(document.title.trim() || "页面资料").replace(/[\\/:*?"<>|]/g, "-").slice(0, 60)}.md`;
  const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return { ok: true, message: `已导出 ${filename}，共 ${lines.join("\n").length} 字符。` };
})();
