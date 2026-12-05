// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, h, nextTick, reactive } from "vue";
import MaterialPicker from "./MaterialPicker.vue";
import type { AssistantContextFile, AssistantContextImage } from "../shared/types";

let unmount: (() => void) | undefined;
afterEach(() => { unmount?.(); document.body.replaceChildren(); vi.unstubAllGlobals(); });

async function mountPicker(sendMessage = vi.fn(), imageError = "") {
  vi.stubGlobal("chrome", { runtime: { sendMessage } });
  const state = reactive({ files: [] as AssistantContextFile[], image: undefined as AssistantContextImage | undefined, confirmed: false, busy: false });
  const root = document.createElement("div");
  document.body.append(root);
  const app = createApp({ render: () => h(MaterialPicker, {
    files: state.files, image: state.image, recipient: "https://model.example/chat\nvision", serviceLabel: "模型 API · vision", serviceEndpoint: "https://model.example/chat", imageError,
    "onUpdate:files": (value) => state.files = value,
    "onUpdate:image": (value) => state.image = value,
    "onUpdate:confirmed": (value) => state.confirmed = value,
    "onUpdate:busy": (value) => state.busy = value
  }) });
  app.mount(root);
  unmount = () => app.unmount();
  await nextTick();
  const button = (text: string) => [...root.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.includes(text))!;
  return { root, state, button };
}

describe("material picker", () => {
  it("reads only checked pages after the user asks, preserving all successful results", async () => {
    const tabs = [1, 2, 3].map((id) => ({ id, title: `页面${id}`, url: `https://docs.example/${id}` }));
    const sendMessage = vi.fn(async (message: { type: string; payload?: { tabId: number } }) => message.type === "yunai:listContextTabs"
      ? { ok: true, tabs } : { ok: true, file: { id: `tab-${message.payload!.tabId}`, name: "页面", sourceUrl: "https://docs.example", content: "正文" } });
    const { root, state, button } = await mountPicker(sendMessage);
    expect(sendMessage).not.toHaveBeenCalled();
    button("选择标签页").click();
    await vi.waitFor(() => expect(root.querySelectorAll('input[type="checkbox"]')).toHaveLength(3));
    expect(sendMessage).toHaveBeenCalledTimes(1);
    const inputs = root.querySelectorAll<HTMLInputElement>('input[type="checkbox"]');
    inputs[0].click();
    await nextTick();
    inputs[2].click();
    await nextTick();
    button("读取选中的页面").click();
    await vi.waitFor(() => expect(state.files).toHaveLength(2));
    expect(state.files.map((file) => file.id)).toEqual(["tab-1", "tab-3"]);
    expect(sendMessage.mock.calls.filter(([message]) => message.type === "yunai:collectContextTab").map(([message]) => message.payload?.tabId)).toEqual([1, 3]);
    expect(state.busy).toBe(false);
  });

  it("keeps per-page errors visible without discarding other materials", async () => {
    const sendMessage = vi.fn(async (message: { type: string }) => message.type === "yunai:listContextTabs"
      ? { ok: true, tabs: [{ id: 1, title: "页面", url: "https://docs.example" }] } : { ok: false, error: "页面已跳转，请重新选择。" });
    const { root, state, button } = await mountPicker(sendMessage);
    state.files.push({ id: "file", name: "本地文件", content: "原资料" });
    button("选择标签页").click();
    await vi.waitFor(() => expect(root.querySelector('input[type="checkbox"]')).not.toBeNull());
    (root.querySelector('input[type="checkbox"]') as HTMLInputElement).click();
    await nextTick();
    button("读取选中的页面").click();
    await vi.waitFor(() => expect(root.textContent).toContain("页面已跳转"));
    expect(state.files).toHaveLength(1);
  });

  it("previews a local image and requires explicit recipient confirmation", async () => {
    const { root, state, button } = await mountPicker();
    const file = new File([Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII="), (char) => char.charCodeAt(0))], "图.png", { type: "image/png" });
    const input = root.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", { value: [file] });
    input.dispatchEvent(new Event("change"));
    await vi.waitFor(() => expect(state.image?.name).toBe("图.png"));
    expect(state.confirmed).toBe(false);
    expect(root.querySelector("img")?.getAttribute("src")).toMatch(/^data:image\/png;base64,/);
    expect(root.textContent).toContain("https://model.example/chat");
    (root.querySelector('input[type="checkbox"]') as HTMLInputElement).click();
    await nextTick();
    expect(state.confirmed).toBe(true);
    button("移除图片").click();
    expect(state.image).toBeUndefined();
    expect(state.confirmed).toBe(false);
  });

  it("shows why the current service cannot receive images", async () => {
    const { root } = await mountPicker(vi.fn(), "图片理解仅支持模型 API 的 OpenAI 兼容格式");
    expect(root.querySelector<HTMLInputElement>('input[type="file"]')!.disabled).toBe(true);
    expect(root.textContent).toContain("OpenAI 兼容格式");
  });
});
