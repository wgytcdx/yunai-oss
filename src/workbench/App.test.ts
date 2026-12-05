// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { createApp, nextTick } from "vue";
import App from "./App.vue";

let unmount: (() => void) | undefined;
afterEach(() => { unmount?.(); document.body.replaceChildren(); window.history.replaceState({}, "", "/"); });

describe("工作台独立导航", () => {
  it("五项网页工具与 19 项增强并列，切换工具不会显示增强面板", async () => {
    window.history.replaceState({}, "", "/tools.html?tool=intranet");
    const root = document.createElement("div"); document.body.append(root);
    const app = createApp(App);
    app.mount(root); unmount = () => app.unmount();
    const buttons = Array.from(root.querySelectorAll<HTMLButtonElement>(".tools-tabs button"));
    expect(buttons).toHaveLength(6);
    expect(buttons.at(-1)?.textContent).toBe("19 项能力增强");
    expect(root.querySelector(".intranet-panel")).not.toBeNull();
    for (const button of buttons.slice(0, 5)) {
      button.click(); await nextTick();
      expect(root.querySelector(".intranet-panel")).toBeNull();
      expect(button.getAttribute("aria-current")).toBe("page");
      expect(root.querySelectorAll('.tools-tabs [aria-current="page"]')).toHaveLength(1);
    }
    buttons.at(-1)!.click(); await nextTick();
    expect(root.querySelector(".intranet-panel")).not.toBeNull();
  });
});
