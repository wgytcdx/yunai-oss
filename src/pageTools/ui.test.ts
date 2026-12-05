// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { mountPageTool } from "./ui";
afterEach(() => vi.unstubAllGlobals());
it("stacks owned toolbars, reserves panel space and releases it after dismissal", async () => {
  vi.stubGlobal("innerHeight",600);
  vi.stubGlobal("requestAnimationFrame",(callback: FrameRequestCallback) => { callback(0); return 0; });
  vi.stubGlobal("ResizeObserver",class { observe() {} unobserve() {} disconnect() {} });
  const make = (tool: string,height: number) => {
    const host = document.createElement("div"); host.dataset.yunaiTool = tool;
    const bar = document.createElement("section"); host.attachShadow({mode:"open"}).append(bar);
    vi.spyOn(bar,"getBoundingClientRect").mockReturnValue({height} as DOMRect);
    return {host,bar};
  };
  const picker = make("picker",100), incident = make("incident",110), panel = document.createElement("div");
  mountPageTool(picker.host,picker.bar); mountPageTool(incident.host,incident.bar); mountPageTool(panel);
  expect(incident.bar.style.bottom).toBe("12px"); expect(picker.bar.style.bottom).toBe("134px");
  expect(panel.style.getPropertyValue("--yunai-toolbar-space")).toBe("246px");
  expect(picker.host.style.getPropertyValue("--yunai-bar-max-height")).toBe("132px");
  incident.host.remove(); await Promise.resolve();
  expect(picker.bar.style.bottom).toBe("12px"); expect(panel.style.getPropertyValue("--yunai-toolbar-space")).toBe("124px");
  picker.host.remove(); await Promise.resolve(); expect(panel.style.getPropertyValue("--yunai-toolbar-space")).toBe("0px");
  panel.remove(); await Promise.resolve();
});
