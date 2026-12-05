import assert from "node:assert/strict";
import { createServer } from "node:http";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { apply } from "../index.js";

test("新建会话不会归档其他连接的会话", async () => {
  let handler;
  let next = 0;
  const archives = [];
  apply({
    effect(fn) { fn(); },
    on() { return () => {}; },
    get() { return { archiveSession: async id => archives.push(id) }; },
    webServer: { register(route) { handler = route.handler; return () => {}; } },
    sessionController: { create: async () => ({ sessionId: `session-${++next}` }) }
  }, { token: "test-only-token" });
  for (let i = 0; i < 2; i++) {
    const req = Object.assign(new EventEmitter(), { method: "POST", url: "/yunai/sessions", headers: { authorization: "Bearer test-only-token" } });
    const res = { setHeader() {}, writeHead() {}, end() {} };
    const done = handler(req, res);
    req.emit("data", Buffer.from("{}"));
    req.emit("end");
    await done;
  }
  assert.equal(next, 2);
  assert.deepEqual(archives, []);
});

test("同一会话拒绝并发请求，并在连接断开时取消后端任务", async () => {
  let handler;
  const cancelled = [];
  apply({
    effect(fn) { fn(); },
    on() { return () => {}; },
    get() {},
    webServer: { register(route) { handler = route.handler; return () => {}; } },
    sessionController: {
      create: async () => ({ sessionId: "session-busy" }),
      cancel: async ({ sessionId }) => { cancelled.push(sessionId); },
      prompt: async () => new Promise(() => {})
    }
  }, { token: "test-only-token" });

  const makeRequest = (body) => {
    const req = Object.assign(new EventEmitter(), { method: "POST", url: "/yunai/prompt", headers: { authorization: "Bearer test-only-token" } });
    const res = Object.assign(new EventEmitter(), {
      statusCode: 0,
      writableEnded: false,
      setHeader() {},
      writeHead(status) { this.statusCode = status; },
      write() {},
      end() { this.writableEnded = true; }
    });
    void handler(req, res);
    req.emit("data", Buffer.from(JSON.stringify(body)));
    req.emit("end");
    return { req, res };
  };

  const first = makeRequest({ text: "第一个请求" });
  await new Promise(resolve => setTimeout(resolve, 0));
  const second = makeRequest({ sessionId: "session-busy", text: "第二个请求" });
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(second.res.statusCode, 409);

  first.res.emit("close");
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(cancelled, ["session-busy"]);
});

test("HTTP prompt → SSE 工具请求 → browser/result → DSH 回复完成", async () => {
  const listeners = new Map();
  const effects = [];
  let handler;
  let tool;
  let received;
  const ctx = {
    inject(_keys, fn) { fn(this); },
    effect(fn) { effects.push(fn()); },
    tools: { register(value) { tool = value; return () => {}; } },
    get() { return undefined; },
    webServer: { register(route) { handler = route.handler; return () => {}; } },
    on(name, listener) {
      const group = listeners.get(name) ?? new Set();
      group.add(listener); listeners.set(name, group);
      return () => group.delete(listener);
    },
    sessionController: {
      async create() { return { sessionId: "session-http" }; },
      async cancel() {},
      async prompt() {
        received = await tool.execute({}, { agent: { session: { id: "session-http" } }, signal: new AbortController().signal });
        for (const listener of [...listeners.get("session/event") ?? []]) {
          listener({ id: "session-http" }, { type: "assistant/message", data: { message: { content: [{ type: "text", text: `读取完成：${received.text}` }] } } });
          listener({ id: "session-http" }, { type: "turn/end", data: { reason: { kind: "end" } } });
        }
      }
    }
  };
  apply(ctx, { token: "test-only-token", browserReadEnabled: true, timeoutMs: 3000 });
  const server = createServer((req, res) => { void handler(req, res); });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const endpoint = `http://127.0.0.1:${server.address().port}/yunai`;
  const headers = { Authorization: "Bearer test-only-token", "Content-Type": "application/json", Origin: "chrome-extension://test" };
  try {
    const foreign = await fetch(`${endpoint}/health`, { headers: { ...headers, Origin: "https://unrelated.example" } });
    assert.equal(foreign.status, 403);
    const health = await (await fetch(`${endpoint}/health`, { headers })).json();
    assert.equal(health.sessionCount, 0);
    assert.equal(health.sessions, undefined);
    const unauthorized = await fetch(`${endpoint}/browser/result`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(unauthorized.status, 401);
    const response = await fetch(`${endpoint}/prompt`, {
      method: "POST", headers, body: JSON.stringify({ text: "请读取已确认的页面", browserClientId: "http-client-unique-token" })
    });
    assert.equal(response.status, 200);
    const reader = response.body.getReader();
    let stream = "";
    let answered = false;
    const decoder = new TextDecoder();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      stream += decoder.decode(value);
      const read = /event: browser_read\ndata: (.+)\n\n/.exec(stream);
      if (read && !answered) {
        answered = true;
        const request = JSON.parse(read[1]);
        const result = await fetch(`${endpoint}/browser/result`, {
          method: "POST", headers, body: JSON.stringify({
            sessionId: request.sessionId, callId: request.callId, clientId: "http-client-unique-token",
            result: { ok: true, title: "预览页面", url: "https://example.com/report", text: "预览核对正文", truncated: false, scope: "top-frame-readable-text" }
          })
        });
        assert.equal(result.status, 200);
        assert.deepEqual(await result.json(), { ok: true });
      }
    }
    assert.equal(answered, true);
    assert.equal(received.text, "预览核对正文");
    assert.match(stream, /读取完成：预览核对正文/);
    assert.match(stream, /event: done/);
  } finally {
    for (const dispose of effects) dispose?.();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
});

test("长任务在 10 分钟后仍交付正文，默认上限为 1 小时", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  let handler, next = 0;
  const listeners = new Set();
  apply({
    effect(fn) { fn(); }, get() {},
    on(name, listener) {
      if (name === "session/event") listeners.add(listener);
      return () => listeners.delete(listener);
    },
    webServer: { register(route) { handler = route.handler; return () => {}; } },
    sessionController: { create: async () => ({ sessionId: String(++next) }), prompt: async () => {} }
  }, { token: "test-only-token" });
  async function start() {
    const req = Object.assign(new EventEmitter(), { method: "POST", url: "/yunai/prompt", headers: { authorization: "Bearer test-only-token" } });
    const chunks = [];
    const res = Object.assign(new EventEmitter(), { setHeader() {}, writeHead() {}, write(chunk) { chunks.push(chunk); }, end() { this.writableEnded = true; } });
    const ready = handler(req, res);
    req.emit("data", Buffer.from('{"text":"长任务"}')); req.emit("end");
    await ready;
    return chunks;
  }
  const first = await start();
  t.mock.timers.tick(610000);
  assert.ok(first.some(chunk => chunk.includes("event: heartbeat")));
  for (const listener of [...listeners]) {
    listener({ id: "1" }, { type: "assistant/message", data: { message: { content: [{ type: "text", text: "最终结论" }] } } });
    listener({ id: "1" }, { type: "turn/end" });
  }
  assert.match(first.join(""), /最终结论[\s\S]*event: done/);
  const finishedLength = first.length;
  const second = await start();
  t.mock.timers.tick(3599999);
  assert.ok(second.every(chunk => !chunk.includes("event: error")));
  t.mock.timers.tick(1);
  assert.match(second.at(-1), /event: error[\s\S]*3600000/);
  assert.equal(first.length, finishedLength);
});

test("agent/assistant-stream 实时逐片下发 delta，工具前置说明与失败重试自动回退且持久结算不重复输出", async () => {
  const listeners = new Map();
  let handler;
  apply({
    effect(fn) { fn(); },
    get() {},
    on(name, listener) {
      const group = listeners.get(name) ?? new Set();
      group.add(listener);
      listeners.set(name, group);
      return () => group.delete(listener);
    },
    webServer: { register(route) { handler = route.handler; return () => {}; } },
    sessionController: {
      create: async () => ({ sessionId: "session-live" }),
      prompt: async () => {}
    }
  }, { token: "test-only-token" });

  const emitLive = (frame) => {
    for (const listener of [...listeners.get("agent/assistant-stream") ?? []]) {
      listener({ agent: { session: { id: "session-live" } }, frame });
    }
  };
  const emitSession = (event) => {
    for (const listener of [...listeners.get("session/event") ?? []]) {
      listener({ id: "session-live" }, event);
    }
  };

  const req = Object.assign(new EventEmitter(), {
    method: "POST",
    url: "/yunai/prompt",
    headers: { authorization: "Bearer test-only-token" }
  });
  const writes = [];
  const res = Object.assign(new EventEmitter(), {
    setHeader() {},
    writeHead() {},
    write(chunk) { writes.push(chunk); },
    end() { this.writableEnded = true; }
  });
  const ready = handler(req, res);
  req.emit("data", Buffer.from('{"text":"请流式回答"}'));
  req.emit("end");
  await ready;

  // 第 1 步：先流式输出一段工具调用前的过渡说明，随后触发 tool-call，应当实时收到 delta 并在进入工具调用时 replace 清空
  emitLive({ type: "start", attemptId: "session-live:1", revision: 1, turn: 1, step: 1 });
  emitLive({ type: "chunk", attemptId: "session-live:1", revision: 2, index: 0, time: 1, chunk: { type: "text-delta", index: 0, text: "先查一下目录…" } });
  assert.ok(writes.some(w => w.includes('event: delta\ndata: {"text":"先查一下目录…"}')), "应当在 turn/end 之前立即写出流式分片");

  emitLive({ type: "chunk", attemptId: "session-live:1", revision: 3, index: 1, time: 2, chunk: { type: "tool-call-delta", index: 1, id: "call-1", name: "bash", argumentsDelta: "{}" } });
  assert.ok(writes.some(w => w.includes('event: replace\ndata: {"text":""}')), "检测到工具调用后应回退前置过渡文本");
  emitSession({ type: "assistant/message", data: { turn: 1, step: 1, message: { content: [{ type: "text", text: "先查一下目录…" }, { type: "tool-call", id: "call-1", name: "bash", arguments: "{}" }] } } });
  emitLive({ type: "end", attemptId: "session-live:1", revision: 4, index: 2, outcome: { kind: "committed", eventType: "assistant/message", seq: 2 } });

  // 第 2 步首次尝试半途失败重试：应通过 replace 清空半句残片
  emitLive({ type: "start", attemptId: "session-live:2", revision: 5, turn: 1, step: 2 });
  emitLive({ type: "chunk", attemptId: "session-live:2", revision: 6, index: 0, time: 3, chunk: { type: "text-delta", index: 0, text: "半截失败内容" } });
  emitSession({ type: "assistant/attempt", data: { turn: 1, step: 2 } });
  emitLive({ type: "end", attemptId: "session-live:2", revision: 7, index: 1, outcome: { kind: "committed", eventType: "assistant/attempt", seq: 3 } });

  // 第 2 步重试成功：逐分片实时流式写出，并在 assistant/message 持久结算时不重复追加
  const beforeFinalStreamCount = writes.length;
  emitLive({ type: "start", attemptId: "session-live:3", revision: 8, turn: 1, step: 2 });
  emitLive({ type: "chunk", attemptId: "session-live:3", revision: 9, index: 0, time: 4, chunk: { type: "text-delta", index: 0, text: "你好，" } });
  assert.equal(writes.length, beforeFinalStreamCount + 1, "首个正式回复分片应在到达瞬间立即写出");
  emitLive({ type: "chunk", attemptId: "session-live:3", revision: 10, index: 1, time: 5, chunk: { type: "text-delta", index: 0, text: "流式输出已恢复！" } });
  assert.equal(writes.length, beforeFinalStreamCount + 2, "第二个正式回复分片应在到达瞬间立即写出");

  const countBeforeSettle = writes.length;
  emitSession({ type: "assistant/message", data: { turn: 1, step: 2, message: { content: [{ type: "text", text: "你好，流式输出已恢复！" }] } } });
  emitLive({ type: "end", attemptId: "session-live:3", revision: 11, index: 2, outcome: { kind: "committed", eventType: "assistant/message", seq: 4 } });
  assert.equal(writes.length, countBeforeSettle, "持久 assistant/message 结算不应重复发送已流式输出的文本");

  emitSession({ type: "turn/end", data: { reason: { kind: "completed" } } });
  assert.match(writes.at(-1), /event: done/);
});
