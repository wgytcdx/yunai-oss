(async () => {
  if (!CSS.highlights || typeof Highlight === "undefined") return { ok: false, message: "当前浏览器不支持页面关键词高亮。" };
  const input = window.prompt("输入要高亮的关键词；留空可清除高亮", "");
  if (input === null) return { ok: false, message: "已取消关键词高亮。" };
  const keyword = input.trim();
  CSS.highlights.delete("yunai-keyword");
  document.getElementById("yunai-keyword-style")?.remove();
  if (!keyword) return { ok: true, message: "已清除页面关键词高亮。" };
  const root = document.querySelector("main, article, [role='main']") || document.body;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const ranges = [];
  let node;
  while ((node = walker.nextNode()) && ranges.length < 500) {
    if (node.parentElement?.closest("script,style,textarea,input,button,select,[contenteditable],nav,header,footer")) continue;
    const text = node.textContent || "";
    let from = 0;
    while (ranges.length < 500) {
      const index = text.toLocaleLowerCase().indexOf(keyword.toLocaleLowerCase(), from);
      if (index < 0) break;
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + keyword.length);
      ranges.push(range);
      from = index + keyword.length;
    }
  }
  if (!ranges.length) return { ok: false, message: `未找到“${keyword}”。` };
  const style = document.createElement("style");
  style.id = "yunai-keyword-style";
  style.textContent = "::highlight(yunai-keyword){background:#fff0a8;color:#182230}";
  document.documentElement.append(style);
  CSS.highlights.set("yunai-keyword", new Highlight(...ranges));
  return { ok: true, message: `已高亮“${keyword}”的 ${ranges.length} 处匹配。` };
})();
