(async () => {
  const root = document.querySelector("main, article, [role='main']") || document.body;
  if (!root) return { ok: false, message: "当前页面没有可复制的正文。" };
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const parts = [];
  let node;
  while ((node = walker.nextNode())) {
    const parent = node.parentElement;
    if (!parent) continue;
    if (parent.closest("nav,header,footer,script,style,button,noscript,aside,[aria-hidden='true']")) continue;
    const text = (node.textContent || "").replace(/\s+/g, " ").trim();
    if (text) parts.push(text);
  }
  const content = parts.join(" ").replace(/\s+/g, " ").trim();
  if (!content) return { ok: false, message: "当前页面没有可复制的可见正文。" };
  let copied = false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      await navigator.clipboard.writeText(content);
      copied = true;
    }
  } catch {
    copied = false;
  }
  if (!copied) {
    try {
      const area = document.createElement("textarea");
      area.value = content;
      document.body.append(area);
      area.select();
      copied = typeof document.execCommand === "function" ? document.execCommand("copy") : false;
      area.remove();
    } catch {
      copied = false;
    }
  }
  return {
    ok: true,
    message: `已抓取正文 ${content.length} 字符${copied ? "，并复制到剪贴板。" : "；剪贴板不可用，已返回文本预览：" + content.slice(0, 120)}`
  };
})();
