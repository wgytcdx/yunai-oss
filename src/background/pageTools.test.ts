import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkMonitor, registerPageTools } from "./pageTools";
import { TOOLS_KEY, type PageMonitor, type ToolsStore } from "../shared/pageTools";
vi.mock("../shared/settings", () => ({ getSettings: async () => ({ excludedDomains: [] }), isDomainExcluded: () => false }));
let store: ToolsStore;
let send: ReturnType<typeof vi.fn>, remove: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers();
  const monitor: PageMonitor = { id: "m", name: "流程", entryUrl: "https://oa.test/", mode: "replay", tabId: 1,
    target: { selector: "#status", tag: "DIV", text: "", label: "", frameUrl: "https://oa.test/" },
    steps: [{ kind: "click", target: { selector: "#view", tag: "BUTTON", label: "查看", text: "", frameUrl: "https://oa.test/" } }],
    identity: "OA-42", intervalMinutes: 5, baseline: "处理中", enabled: true, status: "关注中", failures: 0 };
  store = { monitors: [monitor], notices: [] };
  send = vi.fn(async (_tab, message) => ({ ok: true, text: message.type === "yunai:page:read" ? "已完成" : undefined }));
  remove = vi.fn(async () => undefined);
  vi.stubGlobal("chrome", {
    storage: { local: { get: vi.fn(async () => ({ [TOOLS_KEY]: structuredClone(store) })), set: vi.fn(async value => { store = structuredClone(value[TOOLS_KEY]); }) } },
    tabs: { create: vi.fn(async () => ({ id: 9 })), remove, sendMessage: send },
    webNavigation: { getAllFrames: vi.fn(async () => [{ frameId: 0, url: "https://oa.test/" }]) },
    alarms: { clear: vi.fn(async () => true) }, action: { setBadgeText: vi.fn(async () => undefined) },
    permissions: { contains: vi.fn(async () => false) }
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
describe("background monitoring", () => {
  it("starts without optional notifications and installs click handling after permission is granted",()=>{
    store.monitors=[];
    const messageListener=vi.fn(), permissionAdded=vi.fn(), notificationClicked=vi.fn();
    Object.assign(chrome,{
      notifications:undefined,
      runtime:{onMessage:{addListener:messageListener}},
      alarms:{...chrome.alarms,onAlarm:{addListener:vi.fn()}},
      tabs:{...chrome.tabs,onRemoved:{addListener:vi.fn()}},
      permissions:{...chrome.permissions,onAdded:{addListener:permissionAdded}}
    });
    expect(()=>registerPageTools()).not.toThrow();expect(messageListener).toHaveBeenCalledTimes(1);
    Object.assign(chrome,{notifications:{onClicked:{addListener:notificationClicked}}});
    const granted=permissionAdded.mock.calls[0][0];granted();granted();
    expect(notificationClicked).toHaveBeenCalledTimes(1);
  });
  it("uses a separate inactive tab, replays once, stores one change and closes its own tab", async () => {
    const task = checkMonitor("m"); await vi.runAllTimersAsync(); await task;
    expect(chrome.tabs.create).toHaveBeenCalledWith({ url: "https://oa.test/", active: false });
    expect(send.mock.calls.filter(([,m]) => m.type === "yunai:page:replay")).toHaveLength(1);
    expect(store.notices).toHaveLength(1); expect(store.monitors[0].baseline).toBe("已完成");
    expect(remove).toHaveBeenCalledWith(9); expect(remove).not.toHaveBeenCalledWith(1);
  });
  it("pauses after uncertain replay without retrying clicks or replacing baseline", async () => {
    send.mockImplementation(async (_tab, message) => message.type === "yunai:page:replay" ? { ok: false, error: "步骤执行结果未知" } : { ok: true });
    const task = checkMonitor("m"); await vi.runAllTimersAsync(); await task;
    expect(send.mock.calls.filter(([,m]) => m.type === "yunai:page:replay")).toHaveLength(1);
    expect(store.monitors[0].enabled).toBe(false); expect(store.monitors[0].baseline).toBe("处理中");
    expect(store.notices).toHaveLength(0); expect(remove).toHaveBeenCalledWith(9);
  });
  it("takes a persistent run lease to prevent concurrent replay", async () => {
    const first = checkMonitor("m"), second = checkMonitor("m"); await vi.runAllTimersAsync(); await Promise.all([first, second]);
    expect(chrome.tabs.create).toHaveBeenCalledTimes(1);
  });
});
