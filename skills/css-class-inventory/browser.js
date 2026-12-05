(async () => {
  const counts = new Map();
  for (const element of document.querySelectorAll("*")) {
    const values = element.getAttribute("class");
    if (!values) continue;
    for (const name of values.split(/\s+/)) {
      if (!name) continue;
      counts.set(name, (counts.get(name) || 0) + 1);
    }
  }
  if (!counts.size) return { ok: false, message: "当前页面没有 CSS 类名。" };
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const total = [...counts.values()].reduce((sum, value) => sum + value, 0);
  const list = top.map(([name, count]) => `${name}×${count}`).join("、");
  return { ok: true, message: `共 ${counts.size} 个不同类名、累计 ${total} 次引用。Top ${top.length}：${list}` };
})();
