// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, nextTick } from "vue";
import IntranetPanel from "./IntranetPanel.vue";

let unmount: (() => void) | undefined;
afterEach(() => { unmount?.(); document.body.replaceChildren(); vi.unstubAllGlobals(); });

describe("能力试用", () => {
  it("显示真实接入状态，本地演示不请求服务，弹层支持焦点返回与 Esc", async () => {
    Object.defineProperty(HTMLElement.prototype, "scrollTo", { configurable: true, value: vi.fn() });
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const root = document.createElement("div"); document.body.append(root);
    const app = createApp(IntranetPanel); app.mount(root); unmount = () => app.unmount();
    const cards = Array.from(root.querySelectorAll<HTMLButtonElement>(".intranet-card"));
    const template = cards.find(card => card.textContent?.includes("提示词模板变量"))!;
    expect(template.textContent).toContain("已接入");
    expect(cards.find(card => card.textContent?.includes("内网服务请求策略"))?.textContent).toContain("仅本地演示");
    template.focus(); template.click(); await nextTick();
    const dialog = root.querySelector<HTMLElement>('[role="dialog"]')!;
    const close = dialog.querySelector<HTMLButtonElement>('[aria-label="关闭详情"]')!;
    expect(document.activeElement).toBe(close);
    expect(dialog.textContent).not.toContain("shared/intranet/");
    const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>("button"));
    buttons.at(-1)!.focus();
    buttons.at(-1)!.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(close);
    buttons.find(button => button.textContent === "运行演示")!.click(); await nextTick();
    expect(dialog.querySelector(".intranet-output")?.textContent).toContain("采购申请单");
    expect(fetcher).not.toHaveBeenCalled();
    close.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await nextTick();
    expect(root.querySelector('[role="dialog"]')).toBeNull();
    expect(document.activeElement).toBe(template);
  });
});
