(async () => {
  const tables = [...document.querySelectorAll("table")];
  if (!tables.length) return { ok: false, message: "当前页面没有 HTML 表格。" };
  const input = tables.length === 1 ? "1" : window.prompt(`发现 ${tables.length} 张表格，请输入要导出的序号`, "1");
  if (input === null) return { ok: false, message: "已取消导出。" };
  const index = Number(input);
  if (!Number.isInteger(index) || index < 1 || index > tables.length) return { ok: false, message: "表格序号无效。" };
  const rows = [...tables[index - 1].querySelectorAll("tr")].map((row) =>
    [...row.children].filter((cell) => cell.matches("th,td")).map((cell) => (cell.textContent || "").replace(/\s+/g, " ").trim())
  ).filter((cells) => cells.length);
  if (!rows.length) return { ok: false, message: "所选表格没有可导出的行。" };
  const escapeCell = (value) => {
    const safe = /^[=+@]/.test(value) || /^-(?!\d)/.test(value) ? `'${value}` : value;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const csv = `\ufeff${rows.map((cells) => cells.map(escapeCell).join(",")).join("\r\n")}`;
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `表格-${index}.csv`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return { ok: true, message: `已导出第 ${index} 张表格，共 ${rows.length} 行。` };
})();
