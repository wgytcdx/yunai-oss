(async () => {
  const tables = [...document.querySelectorAll("table")];
  if (!tables.length) return { ok: false, message: "当前页面没有 HTML 表格。" };
  const tableInput = tables.length === 1 ? "1" : window.prompt(`发现 ${tables.length} 张表格，请输入表格序号`, "1");
  if (tableInput === null) return { ok: false, message: "已取消统计。" };
  const tableIndex = Number(tableInput);
  if (!Number.isInteger(tableIndex) || tableIndex < 1 || tableIndex > tables.length) return { ok: false, message: "表格序号无效。" };
  const rows = [...tables[tableIndex - 1].querySelectorAll("tr")].map((row) => [...row.children].filter((cell) => cell.matches("th,td")));
  const columnCount = Math.max(0, ...rows.map((row) => row.length));
  if (!columnCount) return { ok: false, message: "所选表格没有可统计的列。" };
  const columnInput = window.prompt(`输入数值列序号（1–${columnCount}）`, "1");
  if (columnInput === null) return { ok: false, message: "已取消统计。" };
  const column = Number(columnInput);
  if (!Number.isInteger(column) || column < 1 || column > columnCount) return { ok: false, message: "列序号无效。" };
  const values = rows.slice(rows[0]?.some((cell) => cell.tagName === "TH") ? 1 : 0).map((row) => {
    const text = (row[column - 1]?.textContent || "").replace(/[\s,]/g, "");
    return /^[-+]?\d+(?:\.\d+)?$/.test(text) ? Number(text) : NaN;
  }).filter(Number.isFinite);
  if (!values.length) return { ok: false, message: `第 ${column} 列没有可解析的数值。` };
  const sum = values.reduce((total, value) => total + value, 0);
  const minimum = values.reduce((current, value) => Math.min(current, value), Infinity);
  const maximum = values.reduce((current, value) => Math.max(current, value), -Infinity);
  const format = (value) => Number(value.toFixed(4)).toLocaleString("zh-CN");
  return { ok: true, message: `第 ${tableIndex} 张表格第 ${column} 列：${values.length} 个数值；合计 ${format(sum)}；平均 ${format(sum / values.length)}；最小 ${format(minimum)}；最大 ${format(maximum)}。` };
})();
