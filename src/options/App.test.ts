// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp, nextTick } from "vue";
import App from "./App.vue";
import { buildConfigSnapshot } from "../shared/configBackup";
import { getSettings, mergeSettings, saveSettings } from "../shared/settings";
import { desktopRequest, isDesktopPaired } from "../shared/desktopBridge";

vi.mock("../shared/settings", async (original) => {
  const actual = await original<typeof import("../shared/settings")>();
  return { ...actual, getSettings: vi.fn(), saveSettings: vi.fn(async () => undefined) };
});
vi.mock("../shared/desktopBridge", async (original) => ({
  ...await original<typeof import("../shared/desktopBridge")>(), desktopRequest: vi.fn(), isDesktopPaired: vi.fn()
}));
vi.mock("../shared/userSkills", async (original) => ({
  ...await original<typeof import("../shared/userSkills")>(), loadStoredUserSkills: vi.fn(async () => [])
}));

let unmount: (() => void) | undefined;
let setStorage = vi.fn();
const sendMessage = vi.fn(async (_message: { type: string }) => ({ ok: false, error: "无预览存储" }));
async function settle() { for (let i = 0; i < 12; i++) await Promise.resolve(); await nextTick(); }
async function mount() {
  const root = document.createElement("div"); document.body.append(root);
  const app = createApp(App); app.mount(root); unmount = () => app.unmount(); await settle();
  return root;
}
beforeEach(() => {
  vi.mocked(getSettings).mockResolvedValue(mergeSettings());
  vi.mocked(isDesktopPaired).mockResolvedValue(false);
  setStorage = vi.fn(async () => undefined);
  vi.stubGlobal("chrome", {
    runtime: { sendMessage },
    storage: { local: { get: vi.fn(async () => ({})), set: setStorage } }
  });
});
afterEach(() => { unmount?.(); document.body.replaceChildren(); vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("设置任务入口", () => {
  it("在 DSH 设置中保留页面读取说明并保存开关", async () => {
    vi.mocked(getSettings).mockResolvedValue(mergeSettings({ serviceMode: "dsh" }));
    const root = await mount();
    const toggle = root.querySelector<HTMLInputElement>('[aria-label="允许 DSH 请求读取页面"]')!;
    for (const control of root.querySelectorAll("input.switch,select")) {
      expect(Boolean(control.closest("label") || control.hasAttribute("aria-label") || control.hasAttribute("aria-labelledby"))).toBe(true);
    }
    expect(toggle.closest("label")?.textContent).toContain("每次读取前，选择页面、预览正文并确认发送。");
    toggle.click(); await settle();
    expect(vi.mocked(saveSettings).mock.calls.at(-1)?.[0].dshService.browserReadEnabled).toBe(true);
  });

  it("导航换行后按实际高度留出标题空间", async () => {
    const root = await mount();
    const nav = root.querySelector<HTMLElement>(".settings-nav")!;
    vi.spyOn(nav, "getBoundingClientRect").mockReturnValue({ height: 130 } as DOMRect);
    vi.spyOn(window, "getComputedStyle").mockReturnValue({ position: "sticky", top: "14px" } as CSSStyleDeclaration);
    const target = root.querySelector<HTMLElement>("#user-skills")!;
    target.scrollIntoView = vi.fn();
    Array.from(nav.querySelectorAll("button")).find(button => button.textContent === "技能库")!.click();
    await vi.waitFor(() => expect(target.scrollIntoView).toHaveBeenCalled());
    expect(target.style.scrollMarginTop).toBe("160px");
    expect(target.scrollIntoView).toHaveBeenCalled();
  });
  it("滚动定位存在亚像素误差时仍高亮目标分区", async () => {
    const root = await mount();
    const nav = root.querySelector<HTMLElement>(".settings-nav")!;
    vi.spyOn(nav, "getBoundingClientRect").mockReturnValue({ height: 48 } as DOMRect);
    vi.spyOn(window, "getComputedStyle").mockReturnValue({ position: "sticky", top: "14px" } as CSSStyleDeclaration);
    Object.defineProperty(document.documentElement, "scrollHeight", { configurable: true, value: 10000 });
    const sections = Array.from(root.querySelectorAll<HTMLElement>(".settings-anchor"));
    for (const section of sections) {
      vi.spyOn(section, "getBoundingClientRect").mockReturnValue({ top: section.id === "user-skills" ? 78.25 : 1000 } as DOMRect);
    }
    root.querySelector<HTMLElement>("#user-skills")!.scrollIntoView = vi.fn();
    const button = Array.from(nav.querySelectorAll("button")).find(item => item.textContent === "技能库")!;
    vi.useFakeTimers();
    try {
      button.click(); await vi.advanceTimersByTimeAsync(650); await nextTick();
      expect(button.classList.contains("is-active")).toBe(true);
    } finally { vi.useRealTimers(); Reflect.deleteProperty(document.documentElement, "scrollHeight"); }
  });

  it("搜索内置技能、保存手动引导进度与站点动作，不发起 AI 任务", async () => {
    const root = await mount();
    const keyword = root.querySelector<HTMLInputElement>('[aria-label="搜索技能"]')!;
    expect(keyword.closest(".skill-library")).not.toBeNull();
    keyword.value = "日期"; keyword.dispatchEvent(new Event("input", { bubbles: true })); await nextTick();
    expect(root.querySelectorAll(".skill-builtin-card")).toHaveLength(1);
    expect(root.querySelector(".skill-builtin-card")?.textContent).toContain("日期识别与高亮");
    root.querySelector<HTMLButtonElement>(".skill-list-add")!.click(); await nextTick();
    expect(root.querySelector<HTMLInputElement>('[aria-label="启用定时调度"]')).not.toBeNull();
    expect(root.querySelectorAll('[aria-label="离线示例"]')).toHaveLength(1);
    const step = root.querySelector<HTMLInputElement>('#general input[type="checkbox"]')!;
    step.click(); await settle();
    expect(vi.mocked(saveSettings).mock.calls.at(-1)?.[0].onboarding.completed).toEqual(["configure-service"]);
    const site = root.querySelector<HTMLInputElement>('[placeholder="oa.example.com"]')!;
    site.value = "oa.example.com"; site.dispatchEvent(new Event("input", { bubbles: true }));
    const button = Array.from(root.querySelectorAll<HTMLButtonElement>("button")).find(item => item.textContent === "保存站点偏好")!;
    button.click(); await settle();
    expect(vi.mocked(saveSettings).mock.calls.at(-1)?.[0].siteActionPreferences).toEqual([{ hostname: "oa.example.com", defaultAction: "explain" }]);
    expect(sendMessage.mock.calls.some(([message]) => message.type === "yunai:migrateDesktop" || message.type === "yunai:openAssistant")).toBe(false);
  });

  it("导入只先预览，取消不写入，新文件默认合并且错误留在导入区下方", async () => {
    const root = await mount();
    const card = root.querySelector<HTMLElement>(".backup-file-card")!;
    expect(card.textContent).toContain("导入配置文件");
    expect(card.textContent).toContain("导出配置文件");
    const input = card.querySelector<HTMLInputElement>('input[type="file"]')!;
    const snapshot = buildConfigSnapshot({ settings: { yunaiSettings: mergeSettings() } });
    const choose = async (contents: string) => {
      Object.defineProperty(input, "files", { configurable: true, value: [{ name: "config.json", text: async () => contents }] });
      input.dispatchEvent(new Event("change", { bubbles: true })); await settle();
    };
    await choose(JSON.stringify(snapshot));
    expect(card.querySelector(".backup-preview")?.textContent).toContain("config.json");
    expect(card.querySelector<HTMLInputElement>('input[value="merge"]')!.checked).toBe(true);
    card.querySelector<HTMLInputElement>('input[value="replace"]')!.click(); await nextTick();
    await choose(JSON.stringify(snapshot));
    expect(card.querySelector<HTMLInputElement>('input[value="merge"]')!.checked).toBe(true);
    Array.from(card.querySelectorAll("button")).find(button => button.textContent === "取消")!.click(); await nextTick();
    expect(card.querySelector(".backup-preview")).toBeNull();
    expect(sendMessage.mock.calls.some(([message]) => message.type === "yunai:configBackup:import")).toBe(false);
    await choose("invalid json");
    expect(card.querySelector(".backup-preview")).toBeNull();
    expect(root.querySelector("#config-backup > [role=alert]")?.textContent).toContain("配置文件无法读取");
    expect(input.disabled).toBe(false);
    expect(setStorage).not.toHaveBeenCalled();
  });

  it("无法读取桌面配置时保留配对和本地数据", async () => {
    vi.mocked(isDesktopPaired).mockResolvedValue(true);
    vi.mocked(desktopRequest).mockRejectedValue(new Error("桌面版离线"));
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const root = await mount();
    Array.from(root.querySelectorAll<HTMLButtonElement>("button")).find(item => item.textContent === "断开桌面配对")!.click();
    await settle();
    expect(setStorage).not.toHaveBeenCalled();
    expect(root.textContent).toContain("未断开配对");
  });

  it("读取设置和技能成功后一次写入并解除配对，不删除桌面数据", async () => {
    vi.mocked(isDesktopPaired).mockResolvedValue(true);
    vi.mocked(desktopRequest).mockImplementation(async (operation) => operation === "getUserSkills" ? [] : mergeSettings());
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const root = await mount();
    Array.from(root.querySelectorAll<HTMLButtonElement>("button")).find(item => item.textContent === "断开桌面配对")!.click();
    await settle();
    expect(setStorage).toHaveBeenCalledTimes(1);
    expect(setStorage.mock.calls[0][0]).toMatchObject({ yunaiDesktopPaired: false, yunaiUserSkills: [], yunaiSettings: { serviceMode: "external" } });
    expect(root.textContent).toContain("已切换为扩展独立运行");
    expect(vi.mocked(desktopRequest).mock.calls.map(([operation]) => operation)).toEqual(["getSettings", "getUserSkills"]);
  });

  it("检查连接只读取桌面状态，显示核验结果", async () => {
    vi.mocked(desktopRequest).mockImplementation(async operation => operation === "ping"
      ? { connected: true, anyMigrationCompleted: false } : operation === "getSettings" ? mergeSettings() : []);
    const root = await mount();
    Array.from(root.querySelectorAll<HTMLButtonElement>("button")).find(item => item.textContent === "检查桌面连接")!.click();
    await settle();
    expect(root.textContent).toContain("连接检查通过");
    expect(vi.mocked(desktopRequest).mock.calls.map(([operation]) => operation)).toEqual(["ping", "getSettings", "getUserSkills"]);
    expect(setStorage).not.toHaveBeenCalled();
    expect(sendMessage.mock.calls.some(([message]) => message.type === "yunai:migrateDesktop")).toBe(false);
  });

  it("取消迁移确认后不发起写入", async () => {
    vi.mocked(desktopRequest).mockImplementation(async operation => operation === "ping"
      ? { connected: true, anyMigrationCompleted: false } : operation === "getSettings" ? mergeSettings() : []);
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const root = await mount();
    Array.from(root.querySelectorAll<HTMLButtonElement>("button")).find(item => item.textContent === "连接并迁移")!.click();
    await settle();
    expect(root.textContent).toContain("已取消连接");
    expect(setStorage).not.toHaveBeenCalled();
    expect(sendMessage.mock.calls.some(([message]) => message.type === "yunai:migrateDesktop")).toBe(false);
  });

  it("离线解除配对只改配对标记并说明凭据恢复方式", async () => {
    vi.mocked(isDesktopPaired).mockResolvedValue(true);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const root = await mount();
    Array.from(root.querySelectorAll<HTMLButtonElement>("button")).find(item => item.textContent === "离线解除配对")!.click();
    await settle();
    expect(setStorage).toHaveBeenCalledTimes(1);
    expect(setStorage).toHaveBeenCalledWith({ yunaiDesktopPaired: false });
    expect(desktopRequest).not.toHaveBeenCalled();
    expect(root.textContent).toContain("请检查 AI 服务密钥");
  });

  it("拒绝无效桌面配置，保留配对及本地配置", async () => {
    vi.mocked(isDesktopPaired).mockResolvedValue(true);
    vi.mocked(desktopRequest).mockImplementation(async operation => operation === "getSettings" ? {} : []);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const root = await mount();
    Array.from(root.querySelectorAll<HTMLButtonElement>("button")).find(item => item.textContent === "断开桌面配对")!.click();
    await settle();
    expect(setStorage).not.toHaveBeenCalled();
    expect(root.textContent).toContain("未断开配对");
  });

  it("先前自动保存失败后，桌面恢复仍可断开配对", async () => {
    vi.mocked(isDesktopPaired).mockResolvedValue(true);
    vi.mocked(saveSettings).mockRejectedValueOnce(new Error("桌面离线"));
    vi.mocked(desktopRequest).mockImplementation(async operation => operation === "getSettings" ? mergeSettings() : []);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const root = await mount();
    root.querySelector<HTMLInputElement>('#general input[type="checkbox"]')!.click();
    await settle();
    expect(root.textContent).toContain("保存失败");
    Array.from(root.querySelectorAll<HTMLButtonElement>("button")).find(item => item.textContent === "断开桌面配对")!.click();
    await settle();
    expect(setStorage).toHaveBeenCalledWith(expect.objectContaining({ yunaiDesktopPaired: false }));
  });

  it("技能编辑器存在未保存修改时切换或取消会提示确认", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);
    const root = await mount();
    root.querySelector<HTMLButtonElement>(".skill-list-add")!.click();
    await settle();
    const nameInput = root.querySelector<HTMLInputElement>('[placeholder="例如：刷新业务会话"]')!;
    nameInput.value = "未保存的草稿";
    nameInput.dispatchEvent(new Event("input", { bubbles: true }));
    await settle();
    expect(root.querySelector(".skill-editor-header")?.textContent).toContain("未保存");
    const beforeUnloadEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(beforeUnloadEvent);
    expect(beforeUnloadEvent.defaultPrevented).toBe(true);
    Array.from(root.querySelectorAll<HTMLButtonElement>(".skill-editor-header button")).find(b => b.textContent === "取消")!.click();
    await settle();
    expect(confirmSpy).toHaveBeenCalled();
    expect(root.querySelector(".skill-editor-header")).not.toBeNull();
    confirmSpy.mockReturnValue(true);
    Array.from(root.querySelectorAll<HTMLButtonElement>(".skill-editor-header button")).find(b => b.textContent === "取消")!.click();
    await settle();
    expect(root.querySelector(".skill-editor-header")).toBeNull();
    const cleanUnloadEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(cleanUnloadEvent);
    expect(cleanUnloadEvent.defaultPrevented).toBe(false);
  });

  it("按高频使用动线排列导航、页面交互聚合项与排障模块优先级", async () => {
    vi.mocked(getSettings).mockResolvedValue(mergeSettings({ serviceMode: "dsh" }));
    const root = await mount();
    const navLabels = Array.from(root.querySelectorAll(".settings-nav button")).map(button => button.textContent?.trim());
    expect(navLabels).toEqual([
      "常规",
      "AI 服务",
      "窗口与对话",
      "快捷动作",
      "本地资料",
      "网页工具",
      "技能库",
      "配置备份",
      "高级与维护",
      "隐私说明"
    ]);
    const sectionIds = Array.from(root.querySelectorAll<HTMLElement>(".settings-anchor")).map(section => section.id);
    expect(sectionIds).toEqual([
      "general",
      "ai-service",
      "conversation",
      "prompt-actions",
      "local-data",
      "page-tools",
      "user-skills",
      "config-backup",
      "developer",
      "privacy"
    ]);
    const conversationTitles = Array.from(root.querySelectorAll("#conversation .row-title, #conversation .field > span"))
      .map(item => item.textContent?.trim());
    expect(conversationTitles.slice(0, 4)).toEqual([
      "窗口显示方式",
      "选中文字后显示快捷按钮",
      "芋艿悬浮按钮",
      "对话快捷键"
    ]);
    expect(conversationTitles).toContain("截图识别快捷键");
    expect(conversationTitles.at(-1)).toBe("站点排除规则");
    const developerTitles = Array.from(root.querySelectorAll("#developer .row-title")).map(item => item.textContent?.trim());
    expect(developerTitles[0]).toBe("系统诊断");
    expect(developerTitles.at(-1)).toBe("Windows 桌面版");
  });
});
