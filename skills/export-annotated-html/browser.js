(async () => {
  const root = document.querySelector("main, article, [role='main']") || document.body;
  if (!root) return { ok: false, message: "当前页面没有可导出的内容。" };
  const title = (document.title || "").trim() || "页面存档";
  const output = document.implementation.createHTMLDocument(title);
  output.documentElement.lang = "zh-CN";
  const encoding = output.createElement("meta");
  encoding.setAttribute("charset", "utf-8");
  output.head.prepend(encoding);
  const policy = output.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
  output.head.append(policy);
  const style = output.createElement("style");
  style.textContent = "body{font-family:-apple-system,Segoe UI,Arial,sans-serif;line-height:1.6;color:#1a1a1a;max-width:900px;margin:24px auto;padding:0 16px}[data-yunai-keyword],[data-yunai-highlight]{background:#fff0a8}";
  output.head.append(style);
  const heading = output.createElement("h1"), source = output.createElement("p");
  heading.textContent = title;
  source.textContent = `来源：${location.origin}${location.pathname}`;
  const allowedTags = new Set("MAIN ARTICLE SECTION DIV SPAN P H1 H2 H3 H4 H5 H6 A UL OL LI STRONG B EM I CODE PRE BR HR TABLE THEAD TBODY TFOOT TR TH TD BLOCKQUOTE DETAILS SUMMARY MARK DL DT DD".split(" "));
  const blockedTags = new Set("SCRIPT STYLE LINK META BASE IFRAME OBJECT EMBED FORM INPUT TEXTAREA SELECT BUTTON SVG MATH TEMPLATE NOSCRIPT".split(" "));
  const parents = new Map([[root, output.body]]);
  let hasMarks = false;
  // 只创建允许的静态标签，避免复制页面自定义元素时触发构造函数或资源加载。
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
      if (blockedTags.has(node.tagName) || node.id === "yunai-extension-root") return NodeFilter.FILTER_REJECT;
      return allowedTags.has(node.tagName) || node.tagName === "IMG" ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    }
  });
  while (walker.nextNode()) {
    const node = walker.currentNode;
    let parent = node.parentNode;
    while (parent && !parents.has(parent)) parent = parent.parentNode;
    const target = parents.get(parent) || output.body;
    if (node.nodeType === Node.TEXT_NODE || node.tagName === "IMG") {
      target.append(output.createTextNode(node.nodeType === Node.TEXT_NODE ? node.textContent : node.getAttribute("alt") || ""));
      continue;
    }
    const element = output.createElement(node.tagName.toLowerCase());
    if (node.tagName === "A") {
      try {
        const url = new URL(node.getAttribute("href") || "", location.href);
        if (/^https?:$/.test(url.protocol)) element.setAttribute("href", url.href);
      } catch { /* 无效链接保留为文字。 */ }
    }
    for (const name of ["colspan", "rowspan", "data-yunai-keyword", "data-yunai-highlight"]) {
      const value = node.getAttribute(name);
      if (value === null || (/^(colspan|rowspan)$/.test(name) && !/^\d{1,3}$/.test(value))) continue;
      element.setAttribute(name, value);
      if (name.startsWith("data-yunai-")) hasMarks = true;
    }
    target.append(element); parents.set(node, element);
  }
  output.body.prepend(heading, source);
  const html = `<!doctype html>\n${output.documentElement.outerHTML}`;
  const filename = `${title.replace(/[\\/:*?"<>|]/g, "-").slice(0, 60)}-存档.html`;
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return { ok: true, message: `已导出 ${filename}${hasMarks ? "（含部分页面标记）" : ""}，共 ${html.length} 字符；不含外部图片、样式与 CSS Highlight 效果，请核对业务内容后分享。` };
})();
