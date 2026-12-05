(async () => {
  window.__yunaiReadingProgressCleanup?.();
  document.querySelector("[data-yunai-reading-progress]")?.remove();
  const host = document.createElement("div");
  host.dataset.yunaiReadingProgress = "true";
  host.style.cssText = "all:initial;position:fixed;top:0;left:0;right:0;height:3px;z-index:2147483647;pointer-events:none";
  const shadow = host.attachShadow({ mode: "closed" });
  const bar = document.createElement("div");
  bar.style.cssText = "height:3px;width:0%;background:#3e5ce6;transition:width 80ms linear";
  shadow.append(bar);
  const update = () => {
    const doc = document.documentElement;
    const total = (doc.scrollHeight || 0) - (window.innerHeight || 0);
    const ratio = total > 0 ? Math.min(1, Math.max(0, (window.scrollY || doc.scrollTop || 0) / total)) : 0;
    bar.style.width = `${(ratio * 100).toFixed(2)}%`;
  };
  update();
  window.addEventListener("scroll", update, { passive: true });
  window.__yunaiReadingProgressCleanup = () => {
    window.removeEventListener("scroll", update);
    host.remove();
    window.__yunaiReadingProgressCleanup = undefined;
  };
  document.documentElement.append(host);
  return { ok: true, message: "已在页面顶部显示阅读进度条，可重复执行以刷新。" };
})();
