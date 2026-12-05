(async () => {
  const STYLE_ID = "yunai-print-friendly-style";
  document.getElementById(STYLE_ID)?.remove();
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = [
    "@media print {",
    "  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }",
    "  html, body { background: #fff !important; color: #000 !important; }",
    "  nav, header, footer, aside, .ad, .ads, [class*='advert'], [id*='advert'],",
    "  [class*='float'], [class*='toolbar'], [class*='fab'], button, .no-print { display: none !important; }",
    "  table { border-collapse: collapse !important; width: 100% !important; }",
    "  th, td { border: 1px solid #000 !important; padding: 4px 6px !important; }",
    "  a[href]::after { content: ' (' attr(href) ')'; font-size: 90%; }",
    "  img { max-width: 100% !important; }",
    "}"
  ].join("\n");
  (document.head || document.documentElement).append(style);
  let printed = false;
  try {
    if (typeof window.print === "function") {
      window.print();
      printed = true;
    }
  } catch {
    printed = false;
  }
  return {
    ok: true,
    message: `已注入打印友好样式（白底黑字、隐藏导航与悬浮元素、表格加边框）${printed ? "并调用打印。" : "；当前环境不支持自动打印，可手动打印。"}`
  };
})();
