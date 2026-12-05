export const hasExtension = typeof chrome !== "undefined" && !!chrome.runtime?.sendMessage;
export async function request<T = any>(feature: string, action: string, payload: unknown = {}): Promise<T> {
  if (!hasExtension) throw new Error("请在已加载的芋艿扩展中使用此功能。");
  const response = await chrome.runtime.sendMessage({ type: "yunai:" + feature + ":" + action, payload });
  if (!response?.ok) throw new Error(response?.error || "操作失败");
  return response.result as T;
}
export function downloadText(name: string, content: string, type = "application/json"): void {
  const url = URL.createObjectURL(new Blob([content], { type: type + ";charset=utf-8" }));
  const link = document.createElement("a"); link.href = url; link.download = name; link.click();
  window.setTimeout(() => URL.revokeObjectURL(url),30000);
}
