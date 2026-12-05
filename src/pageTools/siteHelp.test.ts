// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HELP_KEY, type SiteHelp } from "../shared/siteHelp";
import { initializeSiteHelp } from "./siteHelp";

vi.mock("../shared/settings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../shared/settings")>();
  return {
    ...actual,
    getSettings: vi.fn(async () => ({ ...actual.DEFAULT_SETTINGS, excludedDomains: [] }))
  };
});

describe("siteHelp lifecycle and scroll repositioning", () => {
  let helpEntries: SiteHelp[] = [];
  let storageListeners: Array<(changes: Record<string, unknown>, area: string) => void> = [];
  const closedShadows = new WeakMap<Element, ShadowRoot>();

  beforeEach(() => {
    helpEntries = [];
    storageListeners = [];
    document.body.replaceChildren();
    const origAttach = Element.prototype.attachShadow;
    vi.spyOn(Element.prototype, "attachShadow").mockImplementation(function (this: Element, init: ShadowRootInit) {
      const sr = origAttach.call(this, init);
      closedShadows.set(this, sr);
      return sr;
    });
    vi.stubGlobal("ResizeObserver", class {
      observe() {}
      disconnect() {}
    });
    vi.stubGlobal("chrome", {
      storage: {
        local: {
          get: vi.fn(async () => ({ [HELP_KEY]: helpEntries, yunaiSettings: { excludedDomains: [] } }))
        },
        onChanged: {
          addListener: vi.fn((fn: (changes: Record<string, unknown>, area: string) => void) => {
            storageListeners.push(fn);
          })
        }
      },
      runtime: {
        onMessage: { addListener: vi.fn() },
        sendMessage: vi.fn()
      }
    });
  });

  afterEach(() => {
    document.body.replaceChildren();
    document.querySelectorAll("[data-yunai-tool]").forEach((el) => el.remove());
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("does not bind scroll/resize listeners when no help entries exist, and repositions in place without destroying host on scroll", async () => {
    const addSpy = vi.spyOn(window, "addEventListener");
    initializeSiteHelp();
    await Promise.resolve();
    await Promise.resolve();

    expect(addSpy.mock.calls.some(([type]) => type === "scroll")).toBe(false);
    expect(document.querySelector("[data-yunai-tool='help']")).toBeNull();

    const target = document.createElement("button");
    target.id = "approve-btn";
    target.textContent = "提交审批";
    let topVal = 40;
    const makeRect = () => ({
      left: 20,
      top: topVal,
      right: 120,
      bottom: topVal + 32,
      width: 100,
      height: 32,
      x: 20,
      y: topVal,
      toJSON: () => ({})
    } as DOMRect);
    vi.spyOn(target, "getBoundingClientRect").mockImplementation(makeRect);
    vi.spyOn(target, "getClientRects").mockImplementation(() => [makeRect()] as unknown as DOMRectList);
    document.body.append(target);

    helpEntries = [{
      id: "help-1",
      page: location.href,
      scope: "site",
      title: "审批说明",
      body: "点击后进入二级审批流。",
      target: { selector: "#approve-btn", text: "提交审批", label: "提交审批", tag: "BUTTON", frameUrl: location.href },
      source: "personal",
      author: "测试",
      enabled: true,
      updatedAt: 1,
      version: "1"
    }];

    storageListeners[0]?.({ [HELP_KEY]: { newValue: helpEntries } }, "local");
    await Promise.resolve();
    await Promise.resolve();

    expect(addSpy.mock.calls.some(([type]) => type === "scroll")).toBe(true);
    const host = document.querySelector<HTMLElement>("[data-yunai-tool='help']")!;
    expect(host).not.toBeNull();
    expect(host.shadowRoot).toBeNull();
    const shadow = closedShadows.get(host)!;
    const marker = shadow.querySelector<HTMLButtonElement>(".marker")!;
    expect(marker.style.top).toBe("40px");

    // Open tip dialog and scroll page: host and marker must stay the same DOM nodes.
    marker.click();
    const tip = shadow.querySelector<HTMLElement>(".tip")!;
    expect(tip).not.toBeNull();

    const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb: FrameRequestCallback) => {
      cb(16);
      return 1;
    });
    topVal = 96;
    window.dispatchEvent(new Event("scroll"));
    expect(rafSpy).toHaveBeenCalled();
    expect(document.querySelector("[data-yunai-tool='help']")).toBe(host);
    expect(shadow.querySelector(".marker")).toBe(marker);
    expect(shadow.querySelector(".tip")).toBe(tip);
    expect(marker.style.top).toBe("96px");
  });
});
