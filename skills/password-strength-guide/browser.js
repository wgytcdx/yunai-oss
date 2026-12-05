(async () => {
  const fields = [...document.querySelectorAll("input[type='password']")];
  if (!fields.length) return { ok: false, message: "当前页面没有密码输入框。" };
  const advice = [];
  fields.forEach((input, index) => {
    const value = typeof input.value === "string" ? input.value : "";
    const length = value.length;
    const hasDigit = /\d/.test(value);
    const hasLower = /[a-z]/.test(value);
    const hasUpper = /[A-Z]/.test(value);
    const hasSymbol = /[^A-Za-z0-9]/.test(value);
    const kinds = [hasDigit, hasLower, hasUpper, hasSymbol].filter(Boolean).length;
    let level = "弱";
    if (length >= 12 && kinds >= 3) level = "强";
    else if (length >= 8 && kinds >= 2) level = "中";
    const missing = [];
    if (length < 8) missing.push("长度至少 8 位");
    if (!hasDigit) missing.push("包含数字");
    if (!hasLower) missing.push("包含小写字母");
    if (!hasUpper) missing.push("包含大写字母");
    if (!hasSymbol) missing.push("包含符号");
    advice.push(`第 ${index + 1} 个密码框：长度 ${length} 位，强度${level}${missing.length ? `，建议${missing.join("、")}` : "，字符组合良好"}`);
  });
  return { ok: true, message: `检测到 ${fields.length} 个密码框（不显示明文）。${advice.join("；")}` };
})();
