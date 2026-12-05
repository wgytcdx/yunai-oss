// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../shared/settings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../shared/settings")>();
  return {
    ...actual,
    getSettings: vi.fn(async () => ({ ...actual.DEFAULT_SETTINGS, excludedDomains: [] }))
  };
});

describe("frameBridge selection reporting", () => {
  const sendMessage = vi.fn(async () => ({ ok: true }));
  let currentSelectionText = "";
  const getBoundingClientRect = vi.fn(() => ({ left: 10, top: 20, width: 100, height: 18 } as DOMRect));

  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
    sendMessage.mockClear();
    getBoundingClientRect.mockClear();
    currentSelectionText = "";
    delete (window as Window & { __yunaiFrameBridgeLoaded__?: boolean }).__yunaiFrameBridgeLoaded__;
    Object.defineProperty(window, "top", { value: {}, configurable: true });
    vi.stubGlobal("chrome", {
      runtime: { id: "test-ext", sendMessage, onMessage: { addListener: vi.fn() } },
      storage: { onChanged: { addListener: vi.fn() } }
    });
    vi.spyOn(window, "getSelection").mockImplementation(() => ({
      toString: () => currentSelectionText,
      rangeCount: currentSelectionText ? 1 : 0,
      getRangeAt: () => ({ getBoundingClientRect } as unknown as Range)
    } as unknown as Selection));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("debounces rapid selection events, skips empty->empty IPC, and sends clear once on non-empty->empty", async () => {
    await import("./frameBridge");
    await Promise.resolve();

    // Empty selection clicks/keyups should not trigger IPC or layout reads.
    document.dispatchEvent(new Event("selectionchange"));
    document.dispatchEvent(new Event("pointerup"));
    document.dispatchEvent(new Event("keyup"));
    vi.advanceTimersByTime(100);
    expect(sendMessage).not.toHaveBeenCalled();
    expect(getBoundingClientRect).not.toHaveBeenCalled();

    // Rapid selection changes collapse into a single debounced IPC call.
    currentSelectionText = "第一段";
    document.dispatchEvent(new Event("selectionchange"));
    currentSelectionText = "第一段完整选区";
    document.dispatchEvent(new Event("selectionchange"));
    document.dispatchEvent(new Event("pointerup"));
    vi.advanceTimersByTime(100);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(getBoundingClientRect).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenLastCalledWith({
      type: "yunai:frameSelectionChanged",
      payload: {
        text: "第一段完整选区",
        rect: { left: 10, top: 20, width: 100, height: 18 }
      }
    });

    // Repeating the same selection text does not resend.
    document.dispatchEvent(new Event("keyup"));
    vi.advanceTimersByTime(100);
    expect(sendMessage).toHaveBeenCalledTimes(1);

    // Clearing selection sends one empty notification without calling getBoundingClientRect, then suppresses subsequent empties.
    currentSelectionText = "";
    document.dispatchEvent(new Event("selectionchange"));
    vi.advanceTimersByTime(100);
    expect(sendMessage).toHaveBeenCalledTimes(2);
    expect(getBoundingClientRect).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenLastCalledWith({
      type: "yunai:frameSelectionChanged",
      payload: { text: "", rect: undefined }
    });

    document.dispatchEvent(new Event("pointerup"));
    vi.advanceTimersByTime(100);
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });

  it("blocks reading selections from password and one-time-code inputs", async () => {
    let messageHandler: ((msg: unknown, sender: unknown, sendResponse: (res: unknown) => void) => void) | undefined;
    vi.stubGlobal("chrome", {
      runtime: {
        id: "test-ext",
        sendMessage,
        onMessage: { addListener: vi.fn((fn) => { messageHandler = fn; }) }
      },
      storage: { onChanged: { addListener: vi.fn() } }
    });
    await import("./frameBridge");
    await Promise.resolve();

    const passwordInput = document.createElement("input");
    passwordInput.type = "password";
    passwordInput.value = "TopSecret123!";
    document.body.append(passwordInput);
    passwordInput.focus();
    passwordInput.selectionStart = 0;
    passwordInput.selectionEnd = 13;

    let response: unknown;
    messageHandler?.({ type: "yunai:readSelectionFromPage" }, { id: "test-ext" }, (res) => { response = res; });
    expect(response).toEqual({ ok: true, text: "", source: undefined });
    passwordInput.remove();
  });
});
