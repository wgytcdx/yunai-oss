(async () => {
  const raw = (window.getSelection ? window.getSelection().toString() : "").trim();
  const normalize = (text) => {
    const value = text.replace(/\s+/g, " ").trim();
    if (!value) return "";
    const urlLike = /^(https?:\/\/|www\.|mailto:|tel:)/i.test(value) || /^[\w.-]+\.[a-z]{2,}(\/|$|\?)/i.test(value);
    if (!urlLike) return value;
    const withScheme = /^https?:\/\//i.test(value) ? value : `https://${value.replace(/^www\./i, "www.")}`;
    try {
      const url = new URL(withScheme);
      return url.href;
    } catch {
      return value;
    }
  };
  const payload = normalize(raw);
  if (!payload) return { ok: false, message: "请先选中要解析的文本或链接。" };
  const isUrl = /^https?:\/\//i.test(payload);
  let scanned = 0;
  if (typeof window.BarcodeDetector === "function") {
    const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
    const images = [...document.querySelectorAll("img")].filter((img) => /^data:image\//i.test(img.src || "")).slice(0, 5);
    for (const img of images) {
      try {
        const codes = await detector.detect(img);
        scanned += codes.length;
      } catch {
        // 忽略单张图片识别失败，保持文本解析结果
      }
    }
  }
  return {
    ok: true,
    message: `已解析选中内容${isUrl ? "（链接）" : "（文本）"}：${payload}${scanned ? `；另从 ${scanned} 张图片识别到二维码。` : ""}`
  };
})();
