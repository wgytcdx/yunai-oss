(async () => {
  const root = document.querySelector("main, article, [role='main']") || document.body;
  const headings = [...root.querySelectorAll("h1,h2,h3,h4")].filter((node) => node.textContent.trim());
  if (!headings.length) return { ok: false, message: "当前页面没有可导航的标题。" };
  document.querySelector("[data-yunai-page-outline]")?.remove();
  window.__yunaiOutlineCleanup?.();
  const host = document.createElement("div");
  host.dataset.yunaiPageOutline = "true";
  host.style.cssText = "all:initial;position:fixed;top:16px;right:16px;z-index:2147483647";
  const shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = `:host{all:initial;position:fixed;top:16px;right:16px;z-index:2147483647}*{box-sizing:border-box}section{width:min(300px,calc(100vw - 32px));max-height:65vh;overflow:auto;background:#fff;border:1px solid #d0d5dd;border-radius:12px;box-shadow:0 12px 32px #18223033;padding:10px;font:13px/1.4 -apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;color:#182230}header{display:flex;justify-content:space-between;align-items:center;font-weight:700;padding:3px 5px 8px}button{display:block;width:100%;border:0;border-radius:6px;background:transparent;text-align:left;padding:7px;color:#344054;cursor:pointer;font:inherit}button:hover{background:#eef5ff}button:focus-visible{outline:2px solid #3e5ce6;outline-offset:1px}header button{width:auto;font-size:18px;line-height:1;padding:2px 6px}`;
  const panel = document.createElement("section");
  const header = document.createElement("header");
  header.textContent = `页面目录 · ${headings.length}`;
  const close = document.createElement("button");
  close.type = "button";
  close.setAttribute("aria-label", "关闭页面目录");
  close.textContent = "×";
  const cleanup = () => {
    window.removeEventListener("keydown", onKeyDown, true);
    window.__yunaiOutlineCleanup = undefined;
    host.remove();
  };
  const onKeyDown = (event) => {
    if (event.key === "Escape") cleanup();
  };
  window.addEventListener("keydown", onKeyDown, true);
  window.__yunaiOutlineCleanup = cleanup;
  close.addEventListener("click", cleanup);
  header.append(close);
  panel.append(header);
  headings.slice(0, 100).forEach((heading) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = heading.textContent.trim().slice(0, 100);
    button.style.paddingLeft = `${7 + (Number(heading.tagName[1]) - 1) * 12}px`;
    button.addEventListener("click", () => heading.scrollIntoView({ behavior: "smooth", block: "start" }));
    panel.append(button);
  });
  shadow.append(style, panel);
  document.documentElement.append(host);
  return { ok: true, message: `已生成页面目录，共 ${headings.length} 个标题。` };
})();
