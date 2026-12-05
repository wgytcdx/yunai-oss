// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

describe("网页浮窗", () => {
  it("网页不能访问 DSH 审批控件；一次连续选区变更只安排一次读取", async () => {
    const listen = () => ({ addListener: vi.fn() });
    vi.stubGlobal("chrome", { storage: { local: { get: async () => ({}) }, onChanged: listen() },
      runtime: { getURL: (name: string) => "chrome-extension://test/" + name,
        sendMessage: async () => ({ ok: true }), onMessage: listen() } });
    vi.useFakeTimers();
    try {
      await import("./index");
      const host = document.getElementById("yunai-extension-root");
      expect(host).not.toBeNull();
      expect(host!.shadowRoot).toBeNull();
      const selection = vi.spyOn(window, "getSelection");
      for (let n = 0; n < 8; n++) document.dispatchEvent(new Event("selectionchange"));
      expect(selection).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(31);
      expect(selection).toHaveBeenCalledTimes(1);
    } finally { vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals(); }
  });
});
