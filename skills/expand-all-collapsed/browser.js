(async () => {
  let expanded = 0;
  for (const details of document.querySelectorAll("details")) {
    if (!details.open) { details.open = true; expanded += 1; }
  }
  for (const node of document.querySelectorAll('[aria-expanded="false"]')) {
    node.setAttribute("aria-expanded", "true");
    try { node.click(); } catch (error) { /* ignore */ }
    expanded += 1;
  }
  for (const node of document.querySelectorAll('[class*="collapse"], [class*="collapsed"]')) {
    if (node.tagName === "DETAILS") continue;
    const cls = node.classList;
    let changed = false;
    for (const name of [...cls]) {
      if (/^(collapsed|is-collapsed|collapse-hidden|is-hidden|closed)$/i.test(name)) { cls.remove(name); changed = true; }
      else if (/^(collapse|collapsible)$/i.test(name) && !cls.contains("show")) { cls.add("show"); changed = true; }
    }
    if (node.getAttribute("aria-hidden") === "true" && /collapse|hide/i.test(node.className)) { node.removeAttribute("aria-hidden"); changed = true; }
    if (node.style && node.style.display === "none") { node.style.display = ""; changed = true; }
    if (changed) expanded += 1;
  }
  if (!expanded) return { ok: false, message: "没有找到可展开的折叠内容。" };
  return { ok: true, message: `已展开 ${expanded} 处折叠内容。` };
})();
