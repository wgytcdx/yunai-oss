(async () => {
  const seen = new Set();
  const targets = [];
  let skipped = 0;
  for (const anchor of document.querySelectorAll("a[href]")) {
    const href = anchor.getAttribute("href") || "";
    if (!href || href.startsWith("#") || href.startsWith("javascript:") || href.startsWith("mailto:") || href.startsWith("tel:")) continue;
    let url;
    try { url = new URL(href, location.href); } catch (error) { continue; }
    if (url.origin !== location.origin) { skipped += 1; continue; }
    if (/(?:^|[/?&_-])(logout|signout|sign-out|logoff|delete|remove|destroy|unsubscribe)(?:$|[/?&_-])/i.test(url.pathname + url.search)) {
      skipped += 1;
      continue;
    }
    if (seen.has(url.href)) continue;
    seen.add(url.href);
    targets.push(url.href);
  }
  if (!targets.length) return { ok: false, message: `没有可探测的同源链接${skipped ? `（跳过外站 ${skipped} 条）` : ""}。` };
  const limited = targets.slice(0, 100);
  let okCount = 0;
  let broken = 0;
  for (const href of limited) {
    try {
      const response = await fetch(href, { method: "HEAD", credentials: "include" });
      if (response.ok) okCount += 1;
      else broken += 1;
    } catch (error) {
      broken += 1;
    }
  }
  return { ok: true, message: `探测 ${limited.length} 条同源链接：正常 ${okCount} 条；失效 ${broken} 条；跳过外站 ${skipped} 条。` };
})();
