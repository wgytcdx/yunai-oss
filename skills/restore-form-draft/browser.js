(async () => {
  try {
    const encoded = localStorage.getItem(`yunai:form-draft:${location.pathname}`);
    if (!encoded) return { ok: false, message: "当前页面没有已保存的表单草稿。" };
    const draft = JSON.parse(encoded);
    if (draft.version !== 1 || !Array.isArray(draft.fields)) return { ok: false, message: "草稿格式无法识别。" };
    const fields = [...document.querySelectorAll("input,textarea,select")].filter((field) =>
      !field.disabled && !["password", "file", "hidden", "submit", "button", "reset", "image"].includes(field.type) &&
      !/^(?:one-time-code|cc-)/i.test(field.autocomplete || "")
    );
    let restored = 0;
    for (const saved of draft.fields) {
      const field = fields[saved.index];
      if (!field || field.tagName !== saved.tag || (field.type || "") !== saved.type || (field.name || "") !== saved.name) continue;
      if (field.type === "checkbox" || field.type === "radio") field.checked = Boolean(saved.checked);
      else if (field.tagName === "SELECT" && field.multiple && Array.isArray(saved.value)) {
        for (const option of field.options) option.selected = saved.value.includes(option.value);
      } else if (typeof saved.value === "string") field.value = saved.value;
      else continue;
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
      restored += 1;
    }
    return { ok: restored > 0, message: `已恢复 ${restored}/${draft.fields.length} 个表单字段；未提交表单。` };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
})();
