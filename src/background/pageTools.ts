import { getSettings, isDomainExcluded } from "../shared/settings";
import { DRAFT_KEY, MONITOR_ALARM, TOOLS_KEY, normalizeObservedText, observedChange, pageUrl, sameDocument,
  validateMonitor, type MonitorDraft, type PageMonitor, type PageNotice, type PageTarget, type ReplayStep, type ToolsStore } from "../shared/pageTools";

let writes: Promise<unknown> = Promise.resolve();
let draftEvents: Promise<unknown> = Promise.resolve();
export async function readTools(): Promise<ToolsStore> {
  const data = await chrome.storage.local.get(TOOLS_KEY);
  const stored = data[TOOLS_KEY] as Partial<ToolsStore> | undefined;
  return {
    monitors: Array.isArray(stored?.monitors) ? stored.monitors.filter(Boolean) as PageMonitor[] : [],
    notices: Array.isArray(stored?.notices) ? stored.notices.filter(Boolean) as PageNotice[] : []
  };
}
export function updateTools<T>(operation: (store: ToolsStore) => T): Promise<T> {
  const next = writes.catch(() => undefined).then(async () => {
    const store = await readTools(); const result = operation(store);
    await chrome.storage.local.set({ [TOOLS_KEY]: store }); return result;
  });
  writes = next; return next;
}
export async function allowedPage(url: string): Promise<void> {
  const host = new URL(pageUrl(url)).hostname;
  if (isDomainExcluded(host, (await getSettings()).excludedDomains)) throw new Error("此站点已被排除。");
}
async function draft(): Promise<MonitorDraft | undefined> {
  return (await chrome.storage.session.get(DRAFT_KEY))[DRAFT_KEY];
}
export async function sendToFrames(tabId: number, message: unknown): Promise<void> {
  const frames = await chrome.webNavigation.getAllFrames({ tabId }).catch(() => []) ?? [];
  await Promise.allSettled(frames.map(frame => chrome.tabs.sendMessage(tabId, message, { frameId: frame.frameId })));
}
export async function ensurePageTools(tabId: number): Promise<void> {
  const frames = await chrome.webNavigation.getAllFrames({ tabId }) ?? [];
  const missing = (await Promise.all(frames.map(async ({ frameId }) =>
    (await chrome.tabs.sendMessage(tabId, { type: "yunai:page:ping" }, { frameId }).catch(() => null))?.ok ? null : frameId
  ))).filter((id): id is number => id !== null);
  if (missing.length) await chrome.scripting.executeScript({ target: { tabId, frameIds: missing }, files: ["assets/pageTools.js"] });
  for (let i = 0; i < 10; i++) {
    try { if ((await chrome.tabs.sendMessage(tabId, { type: "yunai:page:ping" }, { frameId: 0 })).ok) return; } catch { /* initialize */ }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error("无法连接页面，请刷新普通业务页面后重试。");
}
export async function targetMessage(tabId: number, target: PageTarget, message: object): Promise<{ ok: boolean; text?: string; error?: string }> {
  const frames = await chrome.webNavigation.getAllFrames({ tabId }) ?? [];
  const matches = frames.filter(frame => sameDocument(frame.url, target.frameUrl));
  if (matches.length !== 1) throw new Error("目标页面或框架缺失/不唯一，请重新演示。");
  await allowedPage(matches[0].url);
  return chrome.tabs.sendMessage(tabId, { ...message, target }, { frameId: matches[0].frameId });
}
async function notifyChange(monitor: PageMonitor, text: string): Promise<void> {
  let changed = false;
  await updateTools(store => {
    const current = store.monitors.find(item => item.id === monitor.id);
    if (!current?.enabled || (monitor.runToken && current.runToken !== monitor.runToken)) return;
    changed = observedChange(current.baseline, text);
    if (changed) {
      store.notices.unshift({ id: crypto.randomUUID(), monitorId: current.id, name: current.name,
        at: Date.now(), before: current.baseline.slice(0, 1000), after: text.slice(0, 1000), read: false });
      store.notices = store.notices.slice(0, 100); current.lastChangeAt = Date.now();
    }
    current.baseline = text; current.lastCheckAt = Date.now(); current.status = "关注中"; current.failures = 0;
  });
  if (!changed) return;
  await chrome.action.setBadgeText({ text: String((await readTools()).notices.filter(n => !n.read).length) });
  if (await chrome.permissions.contains({ permissions: ["notifications"] })) {
    try { chrome.notifications.create("yunai-monitor-" + monitor.id, { type: "basic",
      iconUrl: "icons/yunai-icon-128.png", title: "芋艿 · " + monitor.name, message: "关注区域有变化，点击查看前后内容。" }); } catch { /* inbox remains available */ }
  }
}
async function pauseMonitor(id: string, reason: string): Promise<void> {
  await updateTools(store => {
    const current = store.monitors.find(m => m.id === id);
    if (current) { current.enabled = false; current.status = reason; current.lastCheckAt = Date.now(); current.failures++; }
  });
  await chrome.alarms.clear(MONITOR_ALARM + id);
}
async function waitTarget(tabId: number, target: PageTarget, message: object): Promise<{ ok: boolean; text?: string }> {
  let error = "页面未就绪";
  for (let i = 0; i < 16; i++) {
    try {
      const result = await targetMessage(tabId, target, message);
      // A replay action is sent only once after its readiness check succeeds.
      if (result.ok) return result;
      error = result.error || error;
      if (/登录|标识|可能修改|已变化|不会回放|仅支持/.test(error)) break;
    } catch (cause) { error = cause instanceof Error ? cause.message : String(cause); }
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(error);
}
export async function checkMonitor(id: string): Promise<void> {
  const token = crypto.randomUUID();
  const monitor = await updateTools(store => {
    const current = store.monitors.find(m => m.id === id);
    if (!current?.enabled || current.runToken) return undefined;
    current.runToken = token; current.runningAt = Date.now(); current.status = "正在检查";
    return structuredClone(current);
  });
  if (!monitor) return;
  let ownedTab: number | undefined;
  const stillEnabled = async () => {
    const current = (await readTools()).monitors.find(m => m.id === id);
    if (!current?.enabled || current.runToken !== token) throw new Error("检查已取消");
  };
  try {
    await allowedPage(monitor.entryUrl);
    let tabId = monitor.tabId;
    if (monitor.mode === "replay") {
      const tab = await chrome.tabs.create({ url: monitor.entryUrl, active: false });
      if (!tab.id) throw new Error("无法创建后台检查页");
      ownedTab = tabId = tab.id;
      await updateTools(s => { const m = s.monitors.find(m => m.id === id); if (m?.runToken === token) m.runTabId = tabId; });
      for (const step of monitor.steps) {
        await stillEnabled();
        await waitTarget(tabId, step.target, { type: "yunai:page:ready", step });
        await stillEnabled();
        const result = await targetMessage(tabId, step.target, { type: "yunai:page:replay", step });
        if (!result.ok) throw new Error(result.error || "回放失败");
      }
    }
    await stillEnabled();
    // Require two equal observations: transient loading text must not become a new baseline.
    let previous = ""; let stable = "";
    for (let i = 0; i < 8; i++) {
      const result = await waitTarget(tabId, monitor.target, { type: "yunai:page:read", identity: monitor.identity });
      const text = normalizeObservedText(result.text ?? "");
      if (text && previous === text) { stable = text; break; }
      previous = text; await new Promise(resolve => setTimeout(resolve, 700)); await stillEnabled();
    }
    if (!stable) throw new Error("区域仍在变化或加载，请重新标注稳定的状态区域。");
    await notifyChange(monitor, stable);
  } catch (error) {
    const current = (await readTools()).monitors.find(m => m.id === id);
    if (current?.enabled) await pauseMonitor(id, error instanceof Error ? error.message : "检查失败，已暂停");
  } finally {
    if (ownedTab) await chrome.tabs.remove(ownedTab).catch(() => undefined);
    await updateTools(s => { const m = s.monitors.find(m => m.id === id); if (m?.runToken === token) {
      delete m.runToken; delete m.runningAt; delete m.runTabId;
    } });
  }
}
async function restoreMonitors(): Promise<void> {
  const now = Date.now();
  for (const monitor of (await readTools()).monitors) {
    if (monitor.runToken) {
      if (monitor.runningAt && now - monitor.runningAt < 2 * 60_000) continue;
      if (monitor.runTabId) await chrome.tabs.remove(monitor.runTabId).catch(() => undefined);
      await updateTools(s => { const m = s.monitors.find(m => m.id === monitor.id); if (m && m.runToken === monitor.runToken) {
        m.enabled = false; m.status = "上次检查中断，请检查演示后恢复"; delete m.runToken; delete m.runTabId; delete m.runningAt;
      } });
    } else if (monitor.enabled) {
      const existing = chrome.alarms.get ? await chrome.alarms.get(MONITOR_ALARM + monitor.id) : undefined;
      if (!existing) await chrome.alarms.create(MONITOR_ALARM + monitor.id, { periodInMinutes: monitor.intervalMinutes });
    }
  }
}
export function registerPageTools(): void {
  chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name.startsWith(MONITOR_ALARM)) void checkMonitor(alarm.name.slice(MONITOR_ALARM.length)); });
  chrome.tabs.onRemoved.addListener(tabId => {
    void readTools().then(store => Promise.all(store.monitors.filter(m => m.mode === "live" && m.tabId === tabId && m.enabled)
      .map(m => pauseMonitor(m.id, "关注页面已关闭，请重新打开并绑定页面"))));
  });
  let notificationClicksRegistered = false;
  const registerNotificationClicks = () => {
    if (notificationClicksRegistered || !chrome.notifications?.onClicked) return;
    chrome.notifications.onClicked.addListener(id => { if (id.startsWith("yunai-monitor-")) void chrome.tabs.create({ url: chrome.runtime.getURL("tools.html") }); });
    notificationClicksRegistered = true;
  };
  registerNotificationClicks();
  chrome.permissions.onAdded.addListener(registerNotificationClicks);
  chrome.runtime?.onInstalled?.addListener(() => void restoreMonitors());
  chrome.runtime?.onStartup?.addListener(() => void restoreMonitors());
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    if (typeof message?.type !== "string" || !message.type.startsWith("yunai:tools:")) return false;
    if (sender.id !== chrome.runtime.id) { reply({ ok: false, error: "消息来源无效" }); return false; }
    const run = () => route(message.type.slice(12), message.payload ?? {}, sender);
    const serialized = ["record", "picked", "select", "cancel"].includes(message.type.slice(12));
    const pending = serialized ? draftEvents.catch(() => undefined).then(run) : run();
    if (serialized) draftEvents = pending;
    void pending.then(result => reply({ ok: true, result }))
      .catch(error => reply({ ok: false, error: error instanceof Error ? error.message : String(error) }));
    return true;
  });
}
async function route(action: string, data: Record<string, any>, sender: chrome.runtime.MessageSender): Promise<unknown> {
  const extensionPage = sender.url?.startsWith(chrome.runtime.getURL("")) ?? false;
  if (!extensionPage) {
    if (!sender.tab?.id || !sender.url) throw new Error("需要网页");
    await allowedPage(sender.url);
    const current = await draft();
    if (action === "hello") return {
      draft: current?.tabId === sender.tab.id ? current : undefined,
      monitors: (await readTools()).monitors.filter(m => m.enabled && m.mode === "live" && m.tabId === sender.tab!.id && sameDocument(m.target.frameUrl, sender.url!))
    };
    if (action === "record" || action === "picked" || action === "select" || action === "cancel") {
      if (!current || current.tabId !== sender.tab.id) throw new Error("没有正在进行的标注");
      if (new URL(sender.url).origin !== new URL(current.entryUrl).origin) throw new Error("演示仅支持同站点页面与框架。");
      if (action === "cancel") { await chrome.storage.session.remove(DRAFT_KEY); await sendToFrames(sender.tab.id, { type: "yunai:page:stop" }); return; }
      if (action === "select") { await sendToFrames(sender.tab.id, { type: "yunai:page:pick" }); return; }
      if (action === "record") {
        if (!current.recording || current.steps.length >= 30) return;
        const step = data.step as ReplayStep;
        if (!step?.target?.selector || step.target.frameUrl !== sender.url || !["click", "input"].includes(step.kind)) throw new Error("演示步骤无效");
        const last = current.steps.at(-1);
        if (step.kind === "input" && last?.kind === "input" && last.target.selector === step.target.selector) current.steps.pop();
        current.steps.push(step);
      } else {
        const target = data.target as PageTarget;
        if (!target?.selector || target.frameUrl !== sender.url) throw new Error("标注来源无效");
        current.target = target; current.baseline = normalizeObservedText(String(data.text ?? "")); current.recording = false;
        await sendToFrames(sender.tab.id, { type: "yunai:page:stop" });
      }
      await chrome.storage.session.set({ [DRAFT_KEY]: current });
      if (action === "picked" && current.workbenchTabId) await chrome.tabs.update(current.workbenchTabId, { active: true }).catch(() => undefined);
      return;
    }
    if (action === "observed") {
      const monitor = (await readTools()).monitors.find(m => m.id === data.id && m.enabled && m.mode === "live" && m.tabId === sender.tab!.id && sameDocument(m.target.frameUrl, sender.url!));
      if (!monitor) return;
      if (data.error) await pauseMonitor(monitor.id, String(data.error).slice(0, 200));
      else await notifyChange(monitor, normalizeObservedText(String(data.text ?? "")));
      return;
    }
    throw new Error("此操作仅允许在工具页执行");
  }
  if (action === "state") return { ...(await readTools()), draft: await draft() };
  if (action === "tabs") return (await chrome.tabs.query({})).filter(t => /^https?:/.test(t.url ?? "")).map(t => ({ id: t.id, title: t.title, url: t.url }));
  if (action === "begin") {
    const tab = await chrome.tabs.get(Number(data.tabId)); await allowedPage(tab.url || "");
    await ensurePageTools(tab.id!);
    const old = await draft(); if (old) await sendToFrames(old.tabId, { type: "yunai:page:stop" });
    const current: MonitorDraft = { tabId: tab.id!, entryUrl: pageUrl(tab.url!), mode: data.mode === "replay" ? "replay" : "live",
      steps: [], recording: data.mode === "replay", workbenchTabId: sender.tab?.id };
    await chrome.storage.session.set({ [DRAFT_KEY]: current });
    await sendToFrames(tab.id!, { type: current.recording ? "yunai:page:record" : "yunai:page:pick" });
    await chrome.tabs.update(tab.id!, { active: true }); return;
  }
  if (action === "save") {
    const current = await draft(); if (!current) throw new Error("请先演示或标注");
    const name = String(data.name ?? "").trim(), identity = String(data.identity ?? "").trim(), interval = Number(data.interval);
    validateMonitor(current, name, identity, interval);
    const monitor: PageMonitor = { id: crypto.randomUUID(), name, entryUrl: current.entryUrl, mode: current.mode,
      tabId: current.tabId, target: current.target!, steps: current.steps, identity, intervalMinutes: interval,
      baseline: current.baseline!, enabled: true, status: "关注中", failures: 0 };
    await updateTools(s => { if (s.monitors.length >= 50) throw new Error("最多保存 50 项关注"); s.monitors.push(monitor); });
    await chrome.alarms.create(MONITOR_ALARM + monitor.id, { periodInMinutes: interval });
    await chrome.storage.session.remove(DRAFT_KEY);
    await sendToFrames(current.tabId, { type: "yunai:page:refresh" }); return;
  }
  if (action === "toggle") {
    const monitor = await updateTools(s => { const m = s.monitors.find(m => m.id === data.id); if (!m) throw new Error("关注不存在");
      m.enabled = !m.enabled; m.status = m.enabled ? "等待检查" : "已手动暂停"; return structuredClone(m); });
    if (monitor.enabled) { await chrome.alarms.create(MONITOR_ALARM + monitor.id, { periodInMinutes: monitor.intervalMinutes }); void checkMonitor(monitor.id); }
    else await chrome.alarms.clear(MONITOR_ALARM + monitor.id);
    await sendToFrames(monitor.tabId, { type: "yunai:page:refresh" }); return;
  }
  if (action === "check") { void checkMonitor(String(data.id)); return; }
  if (action === "bind") {
    const tab = await chrome.tabs.get(Number(data.tabId)); await allowedPage(tab.url || "");
    await updateTools(s => { const m = s.monitors.find(m => m.id === data.id); if (!m || m.mode !== "live") throw new Error("只支持重新绑定当前页关注");
      if (!sameDocument(tab.url!, m.entryUrl)) throw new Error("请选择与原关注地址相同的页面"); m.tabId = tab.id!; m.status = "页面已绑定，可恢复关注"; });
    return;
  }
  if (action === "delete") {
    const target = (await readTools()).monitors.find(m => m.id === data.id);
    await pauseMonitor(String(data.id), "已删除");
    await updateTools(s => { s.monitors = s.monitors.filter(m => m.id !== data.id); });
    if (target?.tabId) await sendToFrames(target.tabId, { type: "yunai:page:refresh" });
    return;
  }
  if (action === "readNotices") { await updateTools(s => s.notices.forEach(n => n.read = true)); await chrome.action.setBadgeText({ text: "" }); return; }
  throw new Error("未知工具操作");
}
