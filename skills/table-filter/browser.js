(async () => {
  const tables = [...document.querySelectorAll("table")];
  if (!tables.length) return { ok: false, message: "当前页面没有 HTML 表格。" };
  const tableInput = tables.length === 1 ? "1" : window.prompt(`发现 ${tables.length} 张表格，请输入表格序号`, "1");
  if (tableInput === null) return { ok: false, message: "已取消筛选。" };
  const index = Number(tableInput);
  if (!Number.isInteger(index) || index < 1 || index > tables.length) return { ok: false, message: "表格序号无效。" };
  const keywordInput = window.prompt("输入筛选关键词；留空恢复全部行", "");
  if (keywordInput === null) return { ok: false, message: "已取消筛选。" };
  const table = tables[index - 1];
  for (const row of table.querySelectorAll("tr[data-yunai-table-filtered]")) {
    row.hidden = false;
    delete row.dataset.yunaiTableFiltered;
  }
  const keyword = keywordInput.trim().toLocaleLowerCase();
  if (!keyword) return { ok: true, message: `已恢复第 ${index} 张表格中由本 Skill 隐藏的行。` };
  let matched = 0;
  let hidden = 0;
  const rows = [...table.querySelectorAll("tr")];
  rows.forEach((row, rowIndex) => {
    if (rowIndex === 0 || row.querySelector("th")) return;
    if ((row.textContent || "").toLocaleLowerCase().includes(keyword)) matched += 1;
    else if (!row.hidden) {
      row.hidden = true;
      row.dataset.yunaiTableFiltered = "true";
      hidden += 1;
    }
  });
  return { ok: true, message: `第 ${index} 张表格筛选完成：匹配 ${matched} 行，临时隐藏 ${hidden} 行。` };
})();
