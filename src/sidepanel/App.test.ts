// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, nextTick } from "vue";
import App from "./App.vue";
import { emptyConversation } from "./conversation";
import type { AIStreamPortMessage } from "../shared/types";
import type { ConversationRecord } from "../shared/conversationHistory";

let unmount: (() => void) | undefined;
afterEach(() => { unmount?.(); unmount = undefined; document.body.replaceChildren(); vi.unstubAllGlobals(); });
async function settle() { for (let i = 0; i < 16; i++) await Promise.resolve(); await nextTick(); }

async function setup(draft?: unknown, customSettings?: unknown) {
  const stored = new Map<string, unknown>(draft ? [["yunai:sidePanelDraft:5", draft]] : []);
  const histories = new Map<string, ConversationRecord>();
  let receive: (event: AIStreamPortMessage) => void = () => undefined;
  let disconnect: () => void = () => undefined;
  let storageListener: (changes: Record<string, { newValue: unknown }>, area: string) => void = () => undefined;
  const port = {
    postMessage: vi.fn(), disconnect: vi.fn(),
    onMessage: { addListener: (fn: typeof receive) => { receive = fn; } },
    onDisconnect: { addListener: (fn: typeof disconnect) => { disconnect = fn; } }
  };
  const sendMessage = vi.fn(async (message: { type: string; payload: any; windowId?: number; draftId?: string }) => {
    if (message.type === "yunai:consumeSidePanelDraft") {
      const key = `yunai:sidePanelDraft:${message.windowId}`;
      if ((stored.get(key) as { id?: string } | undefined)?.id === message.draftId) stored.delete(key);
      return { ok: true };
    }
    if (message.type === "yunai:saveConversation") {
      const record = JSON.parse(JSON.stringify(message.payload.record)) as ConversationRecord;
      record.revision = message.payload.expectedRevision + 1; histories.set(record.id, record);
      return { ok: true, result: { id: record.id, revision: record.revision, forked: false } };
    }
    if (message.type === "yunai:searchConversations") return { ok: true, page: { items: [...histories.values()].map((record) => ({ id: record.id, title: record.title, snippet: record.messages[0]?.content })), hasMore: false } };
    if (message.type === "yunai:getConversation") return { ok: true, record: JSON.parse(JSON.stringify(histories.get(message.payload.id))) };
    return { ok: true };
  });
  const api = {
    runtime: { sendMessage, connect: vi.fn(() => port), openOptionsPage: vi.fn() },
    windows: { getCurrent: vi.fn(async () => ({ id: 5 })) },
    webNavigation: { getFrame: vi.fn() },
    tabs: { query: vi.fn(async () => [{ id: 8, url: "chrome://extensions", title: "扩展程序" }]), get: vi.fn(), sendMessage: vi.fn() },
    storage: {
      local: { get: vi.fn(async () => customSettings ? { yunaiSettings: customSettings } : {}) },
      session: { get: vi.fn(async (key: string) => ({ [key]: stored.get(key) })), remove: vi.fn(async (key: string) => { stored.delete(key); }) },
      onChanged: { addListener: (fn: typeof storageListener) => { storageListener = fn; }, removeListener: vi.fn() }
    }
  };
  vi.stubGlobal("chrome", api);
  const container = document.createElement("div"); document.body.append(container);
  const app = createApp(App); app.mount(container); unmount = () => app.unmount(); await settle();
  const button = (text: string) => [...container.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.trim() === text)!;
  const write = async (text: string) => { const input = container.querySelector<HTMLTextAreaElement>("#question")!; input.value = text; input.dispatchEvent(new Event("input", { bubbles: true })); await settle(); };
  const send = async () => { container.querySelector("form.composer")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await settle(); };
  return { api, container, port, sendMessage, histories, stored, button, write, send, emit: async (event: AIStreamPortMessage) => { receive(event); await settle(); }, disconnect: async () => { disconnect(); await settle(); }, incoming: (value: unknown) => { stored.set("yunai:sidePanelDraft:5", value); storageListener({ "yunai:sidePanelDraft:5": { newValue: value } }, "session"); } };
}

describe("side panel", () => {
  it("chats on restricted pages, saves a streamed answer and keeps history for follow-up", async () => {
    const env = await setup();
    expect(env.api.tabs.query).not.toHaveBeenCalled();
    await env.write("解释审批状态"); await env.send();
    expect(env.port.postMessage).toHaveBeenCalledWith(expect.objectContaining({ selectedText: "解释审批状态", action: "custom" }));
    await env.emit({ type: "chunk", content: "正在审核" }); await env.emit({ type: "done" });
    expect([...env.histories.values()][0].messages[1].status).toBe("done");
    expect([...env.histories.values()][0].extensionOnly).toBe(true);
    expect(env.container.textContent).toContain("正在审核");
    await env.write("需要多久"); await env.send();
    expect(env.port.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ selectedText: expect.stringContaining("正在审核"), userQuestion: "需要多久" }));
  });
  it("requires an explicit preview and send after a context menu action", async () => {
    const env = await setup({ id: "draft", action: "summarize", text: "审批材料", title: "工单页面", url: "https://example.com", truncated: false });
    expect(env.api.runtime.connect).not.toHaveBeenCalled();
    expect(env.container.textContent).toContain("尚未发送");
    env.button("用于新对话").click(); await settle();
    expect(env.container.querySelector<HTMLTextAreaElement>("#material")?.value).toBe("审批材料");
    expect(env.api.runtime.connect).not.toHaveBeenCalled();
    await env.send(); expect(env.port.postMessage).toHaveBeenCalledWith(expect.objectContaining({ action: "summarize", selectedText: "审批材料" }));
  });
  it("preserves a newer selection while saving before using an older draft", async () => {
    const first = { id: "draft-a", action: "summarize", text: "第一段材料", title: "来源 A", url: "https://example.com/a", truncated: false };
    const second = { ...first, id: "draft-b", text: "第二段材料", title: "来源 B" };
    const env = await setup(first); await env.write("已有对话"); await env.send(); await env.emit({ type: "done" });
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const original = env.sendMessage.getMockImplementation()!;
    env.sendMessage.mockImplementationOnce(async (message) => { await gate; return original(message); });
    env.button("用于新对话").click(); await settle();
    env.incoming(second); release(); await settle();
    expect(env.container.querySelector<HTMLTextAreaElement>("#material")?.value).toBe(first.text);
    expect(env.container.querySelector(".incoming-draft")?.textContent).toContain(second.text);
    expect((env.stored.get("yunai:sidePanelDraft:5") as { id: string }).id).toBe(second.id);
  });
  it("reports unsupported page reads while pure chat stays available", async () => {
    const env = await setup(); env.button("读取当前页").click(); await settle();
    expect(env.container.textContent).toContain("此页面不能读取正文");
    expect(env.api.tabs.sendMessage).not.toHaveBeenCalled();
    await env.write("你好"); await env.send(); expect(env.api.runtime.connect).toHaveBeenCalled();
  });
  it("rejects excluded sites before reading any text", async () => {
    const env = await setup();
    env.api.tabs.query.mockResolvedValue([{ id: 8, url: "https://example.com/doc", title: "资料" }]);
    env.api.storage.local.get.mockResolvedValue({ yunaiSettings: { excludedDomains: ["example.com"] } });
    env.button("读取当前页").click(); await settle();
    expect(env.api.tabs.sendMessage).not.toHaveBeenCalled();
    expect(env.container.textContent).toContain("此站点已在设置中排除");
  });
  it("binds page extraction to a document and rejects a same-URL reload", async () => {
    const env = await setup();
    const tab = { id: 8, url: "https://example.com/doc", title: "资料" };
    env.api.tabs.query.mockResolvedValue([tab]); env.api.tabs.get.mockResolvedValue(tab);
    env.api.webNavigation.getFrame.mockResolvedValueOnce({ documentId: "doc-a", url: tab.url }).mockResolvedValueOnce({ documentId: "doc-b", url: tab.url });
    env.api.tabs.sendMessage.mockResolvedValue({ text: "旧文档内容" });
    env.button("读取当前页").click(); await settle();
    expect(env.api.tabs.sendMessage).toHaveBeenCalledWith(8, { type: "yunai:collectFrameText" }, { documentId: "doc-a" });
    expect(env.container.querySelector<HTMLTextAreaElement>("#material")?.value).toBe("");
    expect(env.container.textContent).toContain("页面已刷新或跳转");
  });
  it("preserves partial output on unexpected disconnect and sends stop without assuming cancellation", async () => {
    const env = await setup(); await env.write("分析"); await env.send();
    await env.emit({ type: "chunk", content: "已完成第一步" }); env.button("停止").click(); await settle();
    expect(env.port.postMessage).toHaveBeenLastCalledWith({ type: "stop" });
    expect(env.container.textContent).toContain("正在停止");
    await env.disconnect();
    expect(env.container.textContent).toContain("已完成第一步");
    expect([...env.histories.values()][0].messages[1].status).toBe("error");
    expect(env.container.querySelector(".message.user time")?.textContent).toMatch(/^\d{4}.*\d{2}:\d{2}:\d{2}$/);
    expect(env.container.querySelector(".message.assistant time")?.textContent).toMatch(/^\d{4}.*\d{2}:\d{2}:\d{2}$/);
  });
  it("cancels while loading settings before any request reaches the service", async () => {
    const env = await setup();
    let release: (() => void) | undefined;
    env.api.storage.local.get.mockImplementationOnce(() => new Promise<{}>((resolve) => { release = () => resolve({}); }));
    await env.write("开始"); await env.send();
    env.button("停止").click(); await settle();
    release?.(); await settle();
    expect(env.api.runtime.connect).not.toHaveBeenCalled();
    expect(env.container.textContent).toContain("请求已取消，尚未发送");
  });
  it("retains the current conversation if saving before a new chat fails", async () => {
    const env = await setup(); await env.write("保留这段内容"); await env.send();
    await env.emit({ type: "chunk", content: "已整理结果" }); await env.emit({ type: "done" });
    env.sendMessage.mockRejectedValueOnce(new Error("存储写入失败"));
    env.container.querySelector<HTMLButtonElement>('[aria-label="新对话"]')!.click(); await settle();
    expect(env.container.textContent).toContain("已整理结果");
    expect(env.container.textContent).toContain("历史保存失败");
    expect(env.button("重试保存")).toBeTruthy();
  });
  it("reopens existing history and reuses its DSH session", async () => {
    const env = await setup(); env.api.storage.local.get.mockResolvedValue({ yunaiSettings: { serviceMode: "dsh" } });
    const record = emptyConversation(); record.title = "制度问答"; record.dshSessionId = "session-old";
    record.messages = [{ id: "old", createdAt: 1, role: "assistant", content: "历史结论", action: "summarize", status: "done", triggerSource: "toolbar", sourceText: "制度" }];
    env.histories.set(record.id, record);
    env.container.querySelector<HTMLButtonElement>('[aria-label="历史对话"]')!.click(); await settle();
    env.container.querySelector<HTMLButtonElement>(".history-item")!.click(); await settle();
    expect(env.container.textContent).toContain("历史结论");
    await env.write("继续解释"); await env.send();
    expect(env.port.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({ dshSessionId: "session-old", selectedText: "继续解释", action: "custom" }));
  });
  it("continues DSH history as text after switching to a model API", async () => {
    const env = await setup(); const record = emptyConversation(); record.title = "旧 DSH 对话"; record.dshSessionId = "old-session";
    record.messages = [{ id: "old", createdAt: 1, role: "assistant", content: "既有结论", action: "custom", status: "done", triggerSource: "toolbar", sourceText: "" }];
    env.histories.set(record.id, record);
    env.container.querySelector<HTMLButtonElement>('[aria-label="历史对话"]')!.click(); await settle();
    env.container.querySelector<HTMLButtonElement>(".history-item")!.click(); await settle();
    expect(env.sendMessage.mock.calls.some(([message]) => message.type === "yunai:dshArchive")).toBe(false);
    await env.write("接着解释"); await env.send();
    expect(env.port.postMessage.mock.calls[0][0].dshSessionId).toBeUndefined();
  });
});

const visionSettings = { serviceMode: "external", demoMode: false, externalService: { format: "openai", profiles: { openai: { endpoint: "https://model.example/chat", model: "vision" } } } };
async function chooseImage(container: HTMLElement) {
  const file = new File([Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII="), char => char.charCodeAt(0))], "图.png", { type: "image/png" });
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { value: [file], configurable: true }); input.dispatchEvent(new Event("change"));
  await vi.waitFor(() => expect(container.querySelector(".context-image-preview img")).not.toBeNull());
}
describe("side panel materials", () => {
  it("sends selected pages directly through the extension stream and preserves sources on follow-up", async () => {
    const env = await setup(); const original = env.sendMessage.getMockImplementation()!;
    env.sendMessage.mockImplementation(async (message) => {
      if (message.type === "yunai:listContextTabs") return { ok: true, tabs: [{ id: 1, title: "甲", url: "https://one.example" }, { id: 2, title: "乙", url: "https://two.example" }] };
      if (message.type === "yunai:collectContextTab") return { ok: true, file: { id: `tab-${message.payload.tabId}`, name: `材料${message.payload.tabId}`, content: `正文${message.payload.tabId}`, sourceUrl: message.payload.url } };
      return original(message);
    });
    env.button("选择标签页").click(); await settle();
    for (const checkbox of env.container.querySelectorAll<HTMLInputElement>('.context-tab-list input')) { checkbox.click(); await settle(); }
    env.button("读取选中的页面").click(); await settle();
    expect(env.container.querySelectorAll('.context-file-card')).toHaveLength(2);
    const materials = env.container.querySelector<HTMLDetailsElement>('.material-attachments')!;
    expect(materials.open).toBe(true);
    expect(env.port.postMessage).not.toHaveBeenCalled();
    await env.write("比较这两页"); await env.send();
    expect(env.port.postMessage.mock.calls[0][0].selectedText).toContain("来源：https://one.example");
    expect(env.port.postMessage.mock.calls[0][0].selectedText).toContain("正文2");
    expect(materials.open).toBe(false);
    expect(materials.querySelector('summary')?.textContent).toContain("已选资料 · 2");
    materials.open = true; materials.dispatchEvent(new Event("toggle")); await settle();
    await env.emit({ type: "chunk", content: "比较结果" }); await env.emit({ type: "done" });
    const saved = [...env.histories.values()][0];
    expect(saved.extensionOnly).toBe(true); expect(saved.messages[1].sourceFiles).toHaveLength(2);
    await env.write("继续比较"); await env.send();
    expect(env.port.postMessage.mock.calls[1][0].selectedText).toContain("正文2");
    expect(env.port.postMessage.mock.calls[1][0].selectedText).toContain("比较结果");
    expect(materials.open).toBe(false);
    expect(env.sendMessage.mock.calls.some(([message]) => message.type === "yunai:openAssistant")).toBe(false);
    expect(env.api.tabs.sendMessage).not.toHaveBeenCalled();
  });
  it("keeps the image in side panel memory across failed replies and follow-up, never history or storage", async () => {
    const env = await setup(undefined, visionSettings); await chooseImage(env.container); await env.write("解释图中的内容");
    await env.send(); expect(env.port.postMessage).not.toHaveBeenCalled();
    expect(env.container.textContent).toContain("请先确认图片接收服务");
    env.container.querySelector<HTMLInputElement>('.context-image-preview input[type="checkbox"]')!.click(); await settle(); await env.send();
    const image = env.port.postMessage.mock.calls[0][0].image;
    expect(image.dataUrl).toMatch(/^data:image\/png;base64,/);
    await env.emit({ type: "chunk", content: "已有部分分析" }); await env.emit({ type: "error", error: "服务中断" });
    expect(env.container.textContent).toContain("已有部分分析");
    await env.write("继续分析"); await env.send(); expect(env.port.postMessage.mock.calls[1][0].image).toEqual(image);
    await env.emit({ type: "done" });
    const saved = [...env.histories.values()][0]; expect(saved.messages[1].imageName).toBe("图.png");
    expect(JSON.stringify([...env.histories.values()])).not.toContain("data:image");
    expect(JSON.stringify(env.sendMessage.mock.calls)).not.toContain("data:image");
    expect(JSON.stringify([...env.stored.values()])).not.toContain("data:image");
    env.container.querySelector<HTMLButtonElement>('[aria-label="历史对话"]')!.click(); await settle();
    env.container.querySelector<HTMLButtonElement>('.history-item')!.click(); await settle();
    expect(env.container.querySelector('.context-image-preview img')).toBeNull();
    expect(env.container.textContent).toContain("原图未保存");
    await env.write("只依据已有文字回答"); await env.send(); expect(env.port.postMessage.mock.calls[2][0].image).toBeUndefined();
  });
  it("blocks an image when the selected recipient changes before sending", async () => {
    const env = await setup(undefined, visionSettings); await chooseImage(env.container);
    env.container.querySelector<HTMLInputElement>('.context-image-preview input[type="checkbox"]')!.click(); await settle();
    env.api.storage.local.get.mockResolvedValue({ yunaiSettings: { ...visionSettings, externalService: { format: "openai", profiles: { openai: { endpoint: "https://changed.example/chat", model: "vision" } } } } });
    await env.write("读取图中内容"); await env.send();
    expect(env.port.postMessage).not.toHaveBeenCalled(); expect(env.container.textContent).toContain("图片接收服务已变化");
  });
  it("opens a requested history ID in the extension and marks old records protected when continued", async () => {
    const env = await setup(); const saved = emptyConversation(); delete saved.extensionOnly;
    saved.messages = [{ id: "old", role: "assistant", content: "历史答案", sourceText: "", status: "done", action: "custom", createdAt: 1, triggerSource: "toolbar" }]; env.histories.set(saved.id, saved);
    env.incoming({ id: "resume", conversationId: saved.id, action: "custom", text: "", title: "历史", url: "", truncated: false }); await settle();
    expect(env.container.textContent).toContain("历史答案");
    await env.write("继续"); await env.send(); expect([...env.histories.values()][0].extensionOnly).toBe(true);
    expect(env.api.tabs.sendMessage).not.toHaveBeenCalled();
  });
  it("supports @Skill autocomplete/execution and message regeneration in side panel", async () => {
    const env = await setup();
    const original = env.sendMessage.getMockImplementation()!;
    env.api.tabs.query.mockResolvedValue([{ id: 12, url: "https://oa.example/form", title: "OA 审批单" }]);
    env.sendMessage.mockImplementation(async (message) => {
      if (message.type === "yunai:executeBuiltInSkill") return { ok: true, skillId: message.payload.skillId, operation: message.payload.operation, message: "已提取表单字段。" };
      return original(message);
    });
    const input = env.container.querySelector<HTMLTextAreaElement>("#question")!;
    input.value = "@";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    expect(env.container.querySelector(".skill-menu")).not.toBeNull();
    await env.write("@表单字段清单");
    await env.send();
    expect(env.sendMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: "yunai:executeBuiltInSkill",
      payload: expect.objectContaining({ skillId: "form-field-inventory", tabId: 12, windowId: 5 })
    }));
    expect(env.container.textContent).toContain("已提取表单字段");

    await env.write("解释这条审批规则");
    await env.send();
    await env.emit({ type: "chunk", content: "第一版回答" });
    await env.emit({ type: "done" });
    expect(env.container.textContent).toContain("第一版回答");
    env.button("重新生成").click();
    await settle();
    expect(env.port.postMessage).toHaveBeenCalledTimes(2);
    await env.emit({ type: "chunk", content: "第二版回答" });
    await env.emit({ type: "done" });
    expect(env.container.textContent).toContain("第二版回答");
    expect(env.container.textContent).not.toContain("第一版回答");
  });

  it("updates code-block copy button in place and closes skill confirmation on Escape", async () => {
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const env = await setup();
    env.api.tabs.query.mockResolvedValue([{ id: 12, url: "https://oa.example/form", title: "OA 审批单" }]);

    await env.write("给一段代码");
    await env.send();
    await env.emit({ type: "chunk", content: "```ts\nconst answer = 42;\n```" });
    await env.emit({ type: "done" });

    const codeCopyBtn = env.container.querySelector<HTMLButtonElement>("[data-code-copy]")!;
    const msgStatus = env.container.querySelector<HTMLElement>(".message-actions small[role='status']")!;
    codeCopyBtn.click();
    await settle();
    expect(writeText).toHaveBeenCalledWith("const answer = 42;");
    expect(codeCopyBtn.classList.contains("is-copied")).toBe(true);
    expect(codeCopyBtn.querySelector("span")?.textContent).toBe("已复制");
    expect(codeCopyBtn.getAttribute("aria-label")).toBe("已复制");
    expect(msgStatus.textContent).toBe("");

    await env.write("@批量创建分支");
    void env.send();
    await settle();
    const modal = env.container.querySelector<HTMLElement>('[aria-label="确认执行技能"]');
    expect(modal).not.toBeNull();
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    await settle();
    expect(env.container.querySelector('[aria-label="确认执行技能"]')).toBeNull();
    expect(env.container.textContent).toContain("已取消执行「批量创建分支」");
  });
});
