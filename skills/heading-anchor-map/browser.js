(async () => {
  const root = document.querySelector("main, article, [role='main']") || document.body;
  const headings = [...root.querySelectorAll("h1,h2,h3,h4")].filter((node) => node.textContent.trim());
  if (!headings.length) return { ok: false, message: "当前页面没有可用的标题。" };
  const used = new Set([...document.querySelectorAll("[id]")].map((node) => node.id));
  const lines = [];
  let assigned = 0;
  for (const heading of headings) {
    let id = heading.id;
    if (!id) {
      const base = heading.textContent.trim().toLowerCase()
        .replace(/[\s\u3000]+/g, "-")
        .replace(/[^a-z0-9\u4e00-\u9fff-]/g, "")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 50) || "section";
      id = base;
      let suffix = 1;
      while (used.has(id)) { id = `${base}-${suffix}`; suffix += 1; }
      heading.id = id;
      used.add(id);
      assigned += 1;
    }
    lines.push(`${"  ".repeat(Number(heading.tagName[1]) - 1)}${heading.textContent.trim().slice(0, 80)}\t#${id}`);
  }
  const text = lines.join("\n");
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "标题锚点清单.txt";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return { ok: true, message: `已生成 ${headings.length} 个标题锚点（新分配 ${assigned} 个），并下载映射清单。` };
})();
