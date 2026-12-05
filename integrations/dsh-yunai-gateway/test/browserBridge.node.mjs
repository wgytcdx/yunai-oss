import assert from "node:assert/strict";
import { test } from "node:test";
import { createBrowserBridge } from "../browserBridge.js";

function fixture(config = { browserReadEnabled: true }) {
  let tool;
  const dispose = [];
  const ctx = {
    inject(_keys, callback) { callback(this); },
    effect(fn) { dispose.push(fn()); },
    tools: { register(value) { tool = value; return () => {}; } }
  };
  const bridge = createBrowserBridge(ctx, config);
  const events = [];
  const send = (event, data) => events.push({ event, data });
  const origin = "chrome-extension://example";
  const clientId = "client-unique-token-1";
  const exec = { agent: { session: { id: "session-1" } }, signal: new AbortController().signal };
  const close = () => dispose.forEach(fn => fn?.());
  return { bridge, tool, events, send, origin, clientId, exec, close };
}

const result = { ok: true, title: "报告", url: "https://example.com/report", text: "确认后的正文", truncated: false, scope: "top-frame-readable-text" };

test("默认关闭；启用后只注册一个无参数只读工具", () => {
  const disabled = fixture({});
  assert.equal(disabled.tool, undefined);
  assert.throws(() => disabled.bridge.open("s", "client-unique-token-1", "", () => {}), /disabled/);
  disabled.close();
  const f = fixture();
  assert.equal(f.tool.name, "yunai_read_page");
  assert.equal(f.tool.parameters.additionalProperties, false);
  assert.equal(f.tool.execute({ script: "alert(1)" }, f.exec).ok, false);
  assert.equal(f.tool.execute({}, f.exec).ok, false);
  f.close();
});

test("工具请求等待当前连接返回预览正文，再交还 DSH", async () => {
  const f = fixture();
  f.bridge.open("session-1", f.clientId, f.origin, f.send);
  const task = f.tool.execute({}, f.exec);
  assert.equal(f.events[0].event, "browser_read");
  const { callId } = f.events[0].data;
  f.bridge.accept({ sessionId: "session-1", clientId: f.clientId, callId, result }, f.origin);
  assert.deepEqual(await task, { ...result, sourceType: "untrusted-browser-page-data" });
  assert.throws(() => f.bridge.accept({ sessionId: "session-1", clientId: f.clientId, callId, result }, f.origin), /not found/);
  f.close();
});

test("另一连接、会话或来源不能回答读取请求", async () => {
  const f = fixture();
  f.bridge.open("session-1", f.clientId, f.origin, f.send);
  const task = f.tool.execute({}, f.exec);
  const body = { sessionId: "session-1", clientId: f.clientId, callId: f.events[0].data.callId, result };
  assert.throws(() => f.bridge.open("session-1", "another-client-token", f.origin, f.send), /already connected/);
  assert.throws(() => f.bridge.open("session-1", undefined, f.origin, f.send), /already connected/);
  for (const change of [{ sessionId: "session-2" }, { clientId: "other" }, { callId: "other" }]) {
    assert.throws(() => f.bridge.accept({ ...body, ...change }, f.origin), /not found/);
  }
  assert.throws(() => f.bridge.accept(body, "https://other.example"), /not found/);
  f.bridge.accept(body, f.origin);
  assert.equal((await task).ok, true);
  f.close();
});

test("检查正文大小、来源字段与类型，拒绝后可正常继续", async () => {
  const f = fixture();
  f.bridge.open("session-1", f.clientId, f.origin, f.send);
  const task = f.tool.execute({}, f.exec);
  const body = { sessionId: "session-1", clientId: f.clientId, callId: f.events[0].data.callId };
  for (const invalid of [{ ...result, text: "x".repeat(16001) }, { ...result, url: "file:///secret" }, { ...result, url: "https://example.com/?token=secret" }, { ...result, scope: "script" }]) {
    assert.throws(() => f.bridge.accept({ ...body, result: invalid }, f.origin), /invalid/);
  }
  f.bridge.accept({ ...body, result: { ok: false, error: "用户拒绝" } }, f.origin);
  assert.deepEqual(await task, { ok: false, error: "用户拒绝" });
  f.close();
});

test("断连、取消、超时和插件卸载完成待处理调用", async () => {
  for (const action of ["disconnect", "abort", "timeout", "dispose"]) {
    const f = fixture({ browserReadEnabled: true, browserReadTimeoutMs: 100 });
    const controller = new AbortController();
    const disconnect = f.bridge.open("session-1", f.clientId, f.origin, f.send);
    const task = f.tool.execute({}, { ...f.exec, signal: controller.signal });
    if (action === "disconnect") disconnect();
    if (action === "abort") controller.abort();
    if (action === "dispose") f.close();
    const value = await task;
    assert.equal(value.ok, false);
    assert.throws(() => f.bridge.accept({ sessionId: "session-1", clientId: f.clientId, callId: f.events[0].data.callId, result }, f.origin), /not found/);
    f.close();
  }
});

test("两个会话的读取请求分别返回自己的结果", async () => {
  const f = fixture();
  f.bridge.open("session-1", f.clientId, f.origin, f.send);
  const first = f.tool.execute({}, f.exec);
  f.bridge.open("session-2", "client-unique-token-2", f.origin, f.send);
  const second = f.tool.execute({}, { ...f.exec, agent: { session: { id: "session-2" } } });
  f.bridge.accept({ sessionId: "session-2", clientId: "client-unique-token-2", callId: f.events[1].data.callId, result: { ...result, text: "第二会话" } }, f.origin);
  f.bridge.accept({ sessionId: "session-1", clientId: f.clientId, callId: f.events[0].data.callId, result }, f.origin);
  assert.equal((await first).text, result.text);
  assert.equal((await second).text, "第二会话");
  f.close();
});
