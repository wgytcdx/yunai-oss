import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const profile = await mkdtemp(join(tmpdir(), "yunai-toolbar-"));
const dist = resolve("dist");
const browser = spawn(process.argv[2] || "chrome", [
  "--no-first-run", "--no-default-browser-check", "--remote-debugging-pipe",
  "--user-data-dir=" + profile, "--disable-extensions-except=" + dist, "--load-extension=" + dist, "about:blank"
], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
const exited = once(browser, "exit");
const ready = once(browser, "spawn");
let serial = 0, buffer = "";
const pending = new Map();
browser.stdio[4].setEncoding("utf8").on("data", chunk => {
  const messages = (buffer + chunk).split("\0");
  buffer = messages.pop();
  for (const message of messages) {
    const { id, result, error } = JSON.parse(message);
    if (pending.has(id)) {
      pending.get(id)(result, error);
      pending.delete(id);
    }
  }
});
function send(method, params = {}, sessionId) {
  return new Promise((accept, reject) => {
    const id = ++serial;
    const timeout = setTimeout(() => { pending.delete(id); reject(Error(method + " 超时")); }, 5000);
    pending.set(id, (result, error) => {
      clearTimeout(timeout);
      if (error) reject(Error(error.message)); else accept(result);
    });
    browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
  });
}
async function findTarget(predicate) {
  for (let i = 0; i < 100; i++) {
    const target = (await send("Target.getTargets")).targetInfos.find(predicate);
    if (target) return target;
    await delay(100);
  }
  throw Error("找不到扩展后台或工具栏弹窗");
}
async function evaluate(session, expression) {
  const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, session);
  if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text);
  return result.value;
}

try {
  await ready;
  const worker = await findTarget(t => t.type === "service_worker" && t.url.endsWith("/assets/background.js"));
  const url = new URL("/options.html", worker.url).href;
  const {targetId} = await send("Target.createTarget", {url});
  const attach = async id => (await send("Target.attachToTarget", {targetId: id, flatten: true})).sessionId;
  const options = await attach(targetId);
  for (let i = 0; i < 100 && !await evaluate(options, "Boolean(globalThis.chrome?.action)"); i++) await delay(50);
  await send("Target.activateTarget", { targetId });
  await evaluate(options, "void chrome.action.openPopup()");
  const popup = await attach((await findTarget(t => t.url.endsWith("/popup.html"))).targetId);
  for (let i = 0; i < 100 && !await evaluate(popup, 'document.fonts.status === "loaded" && Boolean(document.querySelector(".header-actions button:last-child"))'); i++) await delay(50);
  const metrics = await evaluate(popup, '(' + (function () {
    const rect = selector => document.querySelector(selector).getBoundingClientRect();
    const lines = selector => {
      const range = document.createRange();
      range.selectNodeContents(document.querySelector(selector));
      return range.getClientRects().length;
    };
    return {
      toolbar: chrome.extension.getViews({ type: "popup" }).includes(window),
      width: innerWidth, scrollWidth: document.documentElement.scrollWidth,
      titleLines: lines(".brand-copy h1"), subtitleLines: lines(".brand-copy p"),
      settingsFits: rect(".header-actions button:last-child").right <= rect(".popup-header").right
    };
  }).toString() + ')()');
  console.log("工具栏弹窗实测：", metrics);
  assert.equal(metrics.toolbar, true);
  assert.equal(metrics.width, 380);
  assert.ok(metrics.scrollWidth <= metrics.width);
  assert.equal(metrics.titleLines, 1);
  assert.equal(metrics.subtitleLines, 1);
  assert.equal(metrics.settingsFits, true);
} finally {
  browser.kill();
  await exited.catch(() => {});
  await rm(profile, { recursive: true, force: true, maxRetries: 3 });
}
