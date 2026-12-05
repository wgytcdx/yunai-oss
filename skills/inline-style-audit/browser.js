(async () => {
  const elements = [...document.querySelectorAll("[style]")];
  if (!elements.length) return { ok: false, message: "当前页面没有内联样式元素。" };
  const props = new Map();
  let declarations = 0;
  for (const element of elements) {
    const style = element.getAttribute("style") || "";
    for (const part of style.split(";")) {
      const name = part.split(":")[0]?.trim().toLowerCase();
      if (!name) continue;
      declarations += 1;
      props.set(name, (props.get(name) || 0) + 1);
    }
  }
  const top = [...props.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const list = top.map(([name, count]) => `${name}×${count}`).join("、");
  return {
    ok: true,
    message: `发现 ${elements.length} 个含 style 属性的元素，共 ${declarations} 条内联声明。高频属性：${list || "无"}`
  };
})();
