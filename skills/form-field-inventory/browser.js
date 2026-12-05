(async () => {
  const fields = [...document.querySelectorAll("input,textarea,select")].filter((field) =>
    !["hidden", "submit", "button", "reset", "image"].includes(field.type)
  );
  if (!fields.length) return { ok: false, message: "当前页面没有可列出的表单字段。" };
  const lines = fields.slice(0, 60).map((field, index) => {
    const label = [...(field.labels || [])].map((item) => item.textContent.trim()).filter(Boolean).join(" / ") ||
      field.getAttribute("aria-label") || field.getAttribute("placeholder") || field.name || field.id || `字段 ${index + 1}`;
    const type = field.tagName.toLowerCase() === "input" ? field.type || "text" : field.tagName.toLowerCase();
    return `${index + 1}. ${label.replace(/\s+/g, " ").slice(0, 80)} · ${type}${field.required ? " · 必填" : ""}`;
  });
  return { ok: true, message: `当前页面共 ${fields.length} 个表单字段${fields.length > 60 ? "（仅显示前 60 个）" : ""}：\n${lines.join("\n")}` };
})();
