(async () => {
  try {
    const fields = [...document.querySelectorAll("input,textarea,select")].filter((field) =>
      !field.disabled && !["password", "file", "hidden", "submit", "button", "reset", "image"].includes(field.type) &&
      !/^(?:one-time-code|cc-|current-password|new-password)/i.test(field.autocomplete || "") &&
      !/(?:password|passwd|secret|token|apikey|api[_-]?key|otp|验证码|密码)/i.test(`${field.name || ""} ${field.id || ""} ${field.getAttribute("aria-label") || ""}`)
    );
    if (!fields.length) return { ok: false, message: "当前页面没有可保存的表单字段。" };
    if (fields.length > 200) return { ok: false, message: "页面字段超过 200 个，请缩小表单范围后再试。" };
    const draft = {
      version: 1,
      savedAt: Date.now(),
      fields: fields.map((field, index) => ({
        index,
        tag: field.tagName,
        type: field.type || "",
        name: field.name || "",
        value: field.tagName === "SELECT" && field.multiple
          ? [...field.selectedOptions].map((option) => option.value)
          : String(field.value || "").slice(0, 5000),
        checked: field.type === "checkbox" || field.type === "radio" ? field.checked : undefined
      }))
    };
    const encoded = JSON.stringify(draft);
    if (encoded.length > 200000) return { ok: false, message: "表单草稿超过 200KB，未保存。" };
    const key = `yunai:form-draft:${location.pathname}`;
    localStorage.setItem(key, encoded);
    return { ok: true, message: `已在当前站点保存 ${fields.length} 个字段的草稿。刷新此页面后可使用“恢复表单草稿”。` };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
})();
