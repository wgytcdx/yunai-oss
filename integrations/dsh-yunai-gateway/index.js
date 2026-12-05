import { createBrowserBridge } from "./browserBridge.js";
import { randomUUID, timingSafeEqual, createHash } from "node:crypto";
import { createServer } from "node:http";

export const name = "dsh-yunai-gateway";
export const inject = ["sessionController", "webServer"];

const PREFIX = "/yunai";
/** v2：统一 interaction 信封；旧 question/approval 事件继续发送以兼容老扩展。 */
const PROTOCOL = "dsh-interaction/1";

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * 深拷贝问题列表，保留 DSH 返回的全部字段（detail、intent、未来新增字段），
 * 不在这里做白名单裁剪。
 */
export function normalizeQuestionsPayload(value) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((question) => {
    if (!isRecord(question)) return [];
    const copy = { ...question };
    if (Array.isArray(question.options)) {
      copy.options = question.options.flatMap((option) => (isRecord(option) ? [{ ...option }] : []));
    }
    return [copy];
  });
}

/** 构造统一交互信封；payload 原样透传。 */
export function buildInteractionEvent(kind, sessionId, callId, payload, timed = false) {
  return {
    protocol: PROTOCOL,
    sessionId,
    interactionId: callId,
    kind,
    ...(timed ? { timed: true } : {}),
    payload
  };
}

export function apply(ctx, config = {}) {
  const token = String(config.token ?? process.env.YUNAI_DSH_TOKEN ?? "").trim();
  const allowedOrigins = Array.isArray(config.allowedOrigins) ? config.allowedOrigins.map(String) : [];
  const allowExtensionOrigins = config.allowExtensionOrigins !== false;
  const defaultCwd = String(config.cwd || process.cwd());
  const timeoutMs = Number(config.timeoutMs) > 0 ? Number(config.timeoutMs) : 3600000;
  const browserBridge = createBrowserBridge(ctx, config);
  const sessions = new Map();
  const streams = new Map(); // sessionId -> Set<send>
  const activePrompts = new Set();
  const pendingQuestions = new Map(); // `${sessionId}:${callId}` -> { resolve, reject }
  const pendingApprovals = new Map(); // `${sessionId}:${callId}` -> { resolve, reject }
  const lastQuestionCallIds = new Map(); // sessionId -> ask_user_question tool callId

  function cors(req, res) {
    const origin = req.headers.origin;
    const allowed = origin && (allowedOrigins.includes(origin) || (allowExtensionOrigins && origin.startsWith("chrome-extension://")));
    if (allowed) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
    }
    res.setHeader("Access-Control-Allow-Headers", "authorization, content-type");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Max-Age", "600");
    return !origin || allowed;
  }

  function authorized(req) {
    const digest = value => createHash("sha256").update(value).digest();
    return Boolean(token) && timingSafeEqual(digest(req.headers.authorization || ""), digest(`Bearer ${token}`));
  }

  function sendJson(res, status, value) {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(value));
  }

  function readJson(req) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on("data", (chunk) => {
        size += chunk.length;
        if (size > 2 * 1024 * 1024) { reject(new Error("body too large")); req.destroy(); return; }
        chunks.push(chunk);
      });
      req.on("end", () => {
        try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {}); }
        catch { reject(new Error("invalid json")); }
      });
      req.on("error", reject);
    });
  }

  function textOfMessage(message) {
    if (!message || !Array.isArray(message.content)) return "";
    return message.content.filter((part) => part && part.type === "text").map((part) => part.text ?? "").join("");
  }

  function sessionIdOf(request) {
    const agent = request?.agent;
    return agent?.session?.id || agent?.sessionId || request?.sessionId || "";
  }

  function sendToSession(sessionId, event, data) {
    const senders = streams.get(sessionId);
    if (!senders) return false;
    for (const send of senders) send(event, data);
    return senders.size > 0;
  }

  function settlePending(map, key, value, event, sessionId, extra = {}) {
    const pending = map.get(key);
    if (!pending) return false;
    map.delete(key);
    pending.resolve(value);
    sendToSession(sessionId, event, { callId: extra.callId ?? key.slice(key.indexOf(":") + 1), ...extra });
    return true;
  }

  async function ensureSession(sessionId, cwd) {
    const now = Date.now();
    for (const [id, record] of sessions) {
      if (!streams.has(id) && now - record.lastEventAt > 7 * 86400000) sessions.delete(id);
    }
    if (sessionId && sessions.has(sessionId)) return sessionId;
    if (sessions.size >= 1000) {
      const idle = [...sessions.keys()].find(id => !streams.has(id));
      if (idle) sessions.delete(idle); else throw new Error("session limit reached");
    }
    if (sessionId) {
      // Let prompt resolve/resume it; record for status only.
      sessions.set(sessionId, { createdAt: Date.now(), lastEventAt: Date.now() });
      return sessionId;
    }
    const created = await ctx.sessionController.create({ cwd: cwd || defaultCwd });
    const id = created.sessionId;
    // 会话切换由扩展定向归档，避免新会话停止其他连接的任务。
    sessions.set(id, { createdAt: Date.now(), lastEventAt: Date.now() });
    return id;
  }

  async function unarchiveIfNeeded(sessionId) {
    const workspace = ctx.get("workspaceRegistry");
    if (!sessionId || !workspace?.archivedSessionIds?.includes(sessionId)) return;
    await workspace.unarchiveSession(sessionId);
  }

  function archivedIds() {
    return new Set(ctx.get("workspaceRegistry")?.archivedSessionIds ?? []);
  }

  async function handle(req, res) {
    if (!cors(req, res)) { sendJson(res, 403, { ok: false, error: "origin not allowed" }); return; }
    if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }
    if (!token) { sendJson(res, 503, { ok: false, error: "gateway token is not configured" }); return; }
    if (!authorized(req)) { sendJson(res, 401, { ok: false, error: "unauthorized" }); return; }

    const url = new URL(req.url, "http://127.0.0.1");

    if (req.method === "GET" && url.pathname === `${PREFIX}/health`) {
      sendJson(res, 200, {
        ok: true,
        protocol: PROTOCOL,
        liveStream: true,
        browserReadEnabled: browserBridge.enabled,
        sessionCount: sessions.size
      });
      return;
    }

    if (req.method === "GET" && url.pathname === `${PREFIX}/sessions`) {
      const archived = archivedIds();
      sendJson(res, 200, {
        ok: true,
        sessions: [...sessions.entries()].map(([id, value]) => ({ id, ...value, archived: archived.has(id) }))
      });
      return;
    }

    if (req.method === "POST" && url.pathname === `${PREFIX}/sessions`) {
      let body;
      try { body = await readJson(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error.message || error) }); return; }
      try {
        const requested = typeof body.sessionId === "string" ? body.sessionId : "";
        await unarchiveIfNeeded(requested);
        const sessionId = await ensureSession(requested, body.cwd);
        sendJson(res, 200, { ok: true, sessionId });
      } catch (error) {
        sendJson(res, 500, { ok: false, error: String(error.message || error) });
      }
      return;
    }

    if (req.method === "POST" && url.pathname === `${PREFIX}/browser/result`) {
      try {
        const body = await readJson(req);
        browserBridge.accept(body, req.headers.origin || "");
        sendJson(res, 200, { ok: true });
      } catch (error) {
        sendJson(res, 409, { ok: false, error: String(error.message || error) });
      }
      return;
    }

    if (req.method === "POST" && url.pathname === `${PREFIX}/prompt`) {
      let body;
      try { body = await readJson(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error.message || error) }); return; }
      const text = typeof body.text === "string" ? body.text.trim() : "";
      if (!text) { sendJson(res, 400, { ok: false, error: "text required" }); return; }

      let sessionId;
      try {
        const requested = typeof body.sessionId === "string" ? body.sessionId : "";
        await unarchiveIfNeeded(requested);
        sessionId = await ensureSession(requested, body.cwd);
      }
      catch (error) { sendJson(res, 500, { ok: false, error: String(error.message || error) }); return; }

      if (activePrompts.has(sessionId)) {
        sendJson(res, 409, { ok: false, error: "当前 DSH 会话已有进行中的请求，请等待完成后再试。" });
        return;
      }
      activePrompts.add(sessionId);

      req.socket?.setNoDelay?.(true);
      const send = (event, data) => {
        if (!res.writableEnded) {
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
          res.flush?.();
        }
      };
      let closeBrowser;
      try { closeBrowser = browserBridge.open(sessionId, body.browserClientId, req.headers.origin || "", send); }
      catch (error) {
        activePrompts.delete(sessionId);
        sendJson(res, 409, { ok: false, error: String(error.message || error) });
        return;
      }

      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no"
      });
      res.flushHeaders?.();
      const sessionStreams = streams.get(sessionId) ?? new Set();
      sessionStreams.add(send);
      streams.set(sessionId, sessionStreams);
      send("session", { sessionId, protocol: PROTOCOL });

      let closed = false;
      let timer;
      let disposeLiveStream;
      let activeAttempt = null;
      let committedText = "";
      let currentBubbleText = "";
      let thinkingDoneSent = false;
      let cancelRequested = false;

      const emitThinkingDone = () => {
        if (thinkingDoneSent) return;
        thinkingDoneSent = true;
        send("thinking_done", {});
      };

      const rollbackToCommitted = () => {
        if (currentBubbleText === committedText) return;
        currentBubbleText = committedText;
        send("replace", { text: committedText });
      };

      const appendLiveDelta = (deltaText) => {
        if (!deltaText) return;
        emitThinkingDone();
        currentBubbleText += deltaText;
        send("delta", { text: deltaText });
      };

      const heartbeat = setInterval(() => send("heartbeat", {}), 15000);
      const cleanup = (reason = "disconnect") => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        if (timer) clearTimeout(timer);
        lastQuestionCallIds.delete(sessionId);
        activePrompts.delete(sessionId);
        if (reason !== "complete" && !cancelRequested && typeof ctx.sessionController.cancel === "function") {
          cancelRequested = true;
          void ctx.sessionController.cancel({ sessionId }).catch(() => undefined);
        }
        closeBrowser();
        disposeLiveStream?.();
        dispose?.();
        sessionStreams.delete(send);
        if (!sessionStreams.size) {
          streams.delete(sessionId);
          for (const [key, pending] of pendingQuestions) {
            if (!key.startsWith(`${sessionId}:`)) continue;
            pendingQuestions.delete(key);
            pending.reject(new Error("extension disconnected"));
          }
          for (const [key, pending] of pendingApprovals) {
            if (!key.startsWith(`${sessionId}:`)) continue;
            pendingApprovals.delete(key);
            pending.reject(new Error("extension disconnected"));
          }
        }
      };

      disposeLiveStream = ctx.on("agent/assistant-stream", (payload) => {
        if (closed || sessionIdOf(payload) !== sessionId) return;
        const frame = payload?.frame;
        if (!isRecord(frame)) return;
        const record = sessions.get(sessionId);
        if (record) record.lastEventAt = Date.now();

        if (frame.type === "start") {
          rollbackToCommitted();
          const separator = committedText && !committedText.endsWith("\n") ? "\n\n" : "";
          activeAttempt = {
            attemptId: frame.attemptId,
            turn: frame.turn,
            step: frame.step,
            separator,
            separatorEmitted: false,
            streamedText: "",
            hasToolCall: false,
            settled: false
          };
          return;
        }

        if (frame.type === "chunk") {
          if (!activeAttempt || activeAttempt.attemptId !== frame.attemptId) return;
          const chunk = frame.chunk;
          if (!isRecord(chunk)) return;

          if (
            (chunk.type === "block-start" && chunk.blockType === "tool-call")
            || chunk.type === "tool-call-delta"
            || (chunk.type === "block-end" && isRecord(chunk.block) && chunk.block.type === "tool-call")
          ) {
            activeAttempt.hasToolCall = true;
            rollbackToCommitted();
            return;
          }

          if (chunk.type === "text-delta" && typeof chunk.text === "string" && chunk.text && !activeAttempt.hasToolCall) {
            if (activeAttempt.separator && !activeAttempt.separatorEmitted) {
              activeAttempt.separatorEmitted = true;
              appendLiveDelta(activeAttempt.separator);
            }
            activeAttempt.streamedText += chunk.text;
            appendLiveDelta(chunk.text);
          }
          return;
        }

        if (frame.type === "end") {
          if (!activeAttempt || activeAttempt.attemptId !== frame.attemptId) return;
          const outcome = frame.outcome;
          if (!activeAttempt.settled && (!isRecord(outcome) || outcome.kind === "abandoned" || outcome.eventType === "assistant/attempt")) {
            rollbackToCommitted();
          }
          activeAttempt = null;
        }
      }, { global: true });

      const dispose = ctx.on("session/event", (session, event) => {
        if (closed || session?.id !== sessionId) return;
        const record = sessions.get(sessionId);
        if (record) record.lastEventAt = Date.now();
        if (event.type === "assistant/attempt") {
          if (activeAttempt) activeAttempt.settled = true;
          rollbackToCommitted();
          return;
        }
        if (event.type === "assistant/message") {
          const message = event.data?.message;
          const content = Array.isArray(message?.content) ? message.content : [];
          // 带 tool-call 的 assistant 消息是工具前的过程说明，不并入最终正文；若此前已实时流式下发过前置片段，则回退至已确认正文
          if (content.some((part) => part && part.type === "tool-call")) {
            if (activeAttempt) {
              activeAttempt.hasToolCall = true;
              activeAttempt.settled = true;
            }
            rollbackToCommitted();
            return;
          }
          const textPart = textOfMessage(message);
          if (activeAttempt && !activeAttempt.settled) {
            activeAttempt.settled = true;
            const prefix = activeAttempt.separatorEmitted
              ? activeAttempt.separator
              : (textPart && committedText && !committedText.endsWith("\n") ? "\n\n" : "");
            const targetText = textPart ? `${committedText}${prefix}${textPart}` : committedText;
            if (currentBubbleText === targetText) {
              committedText = targetText;
            } else if (targetText.startsWith(currentBubbleText)) {
              appendLiveDelta(targetText.slice(currentBubbleText.length));
              committedText = targetText;
            } else {
              emitThinkingDone();
              currentBubbleText = targetText;
              committedText = targetText;
              send("replace", { text: targetText });
            }
            return;
          }
          if (textPart) {
            const prefix = committedText && !committedText.endsWith("\n") ? "\n\n" : "";
            appendLiveDelta(`${prefix}${textPart}`);
            committedText = currentBubbleText;
          }
          return;
        }
        if (event.type === "tool/call") {
          if (event.data?.name === "ask_user_question" && typeof event.data?.callId === "string") {
            lastQuestionCallIds.set(sessionId, event.data.callId);
          }
          send("tool", { callId: event.data?.callId, name: event.data?.name, args: event.data?.arguments, status: "call" });
          return;
        }
        if (event.type === "tool/result") {
          const message = event.data?.message;
          send("tool", {
            callId: message?.toolCallId ?? event.data?.callId,
            status: "result",
            result: textOfMessage(message)
          });
          return;
        }
        if (event.type === "approval/asked") {
          // approval/request waterfall 才是可应答路径；审计事件仅用于同步状态。
          return;
        }
        if (event.type === "turn/end") {
          send("done", { stopReason: event.data?.reason?.kind ?? "end" });
          cleanup("complete");
          if (!res.writableEnded) res.end();
        }
      }, { global: true });
      timer = setTimeout(() => {
        send("error", { message: `已达到 DSH 网关配置的等待上限（${timeoutMs} 毫秒）。` });
        cleanup("timeout");
        if (!res.writableEnded) res.end();
      }, timeoutMs);
      res.on("close", cleanup);

      try {
        await ctx.sessionController.prompt({
          requestId: `yunai-${randomUUID()}`,
          sessionId,
          mode: "queue",
          content: [{ type: "text", text }]
        }, new AbortController().signal);
      } catch (error) {
        send("error", { message: String(error.message || error) });
        cleanup("error");
        if (!res.writableEnded) res.end();
      }
      return;
    }

    if (req.method === "POST" && url.pathname === `${PREFIX}/cancel`) {
      let body;
      try { body = await readJson(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error.message || error) }); return; }
      const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
      if (!sessionId) { sendJson(res, 400, { ok: false, error: "sessionId required" }); return; }
      try {
        await ctx.sessionController.cancel({ sessionId });
        sendJson(res, 200, { ok: true });
      } catch (error) {
        sendJson(res, 500, { ok: false, error: String(error.message || error) });
      }
      return;
    }

    if (req.method === "POST" && url.pathname === `${PREFIX}/archive`) {
      let body;
      try { body = await readJson(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error.message || error) }); return; }
      const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
      if (!sessionId) { sendJson(res, 400, { ok: false, error: "sessionId required" }); return; }
      const workspace = ctx.get("workspaceRegistry");
      if (!workspace?.archiveSession) { sendJson(res, 501, { ok: false, error: "workspaceRegistry unavailable" }); return; }
      try {
        await workspace.archiveSession(sessionId, { stopActivity: true });
        sendJson(res, 200, { ok: true, archived: true });
      } catch (error) {
        sendJson(res, 500, { ok: false, error: String(error.message || error) });
      }
      return;
    }

    if (req.method === "POST" && url.pathname === `${PREFIX}/unarchive`) {
      let body;
      try { body = await readJson(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error.message || error) }); return; }
      const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
      if (!sessionId) { sendJson(res, 400, { ok: false, error: "sessionId required" }); return; }
      const workspace = ctx.get("workspaceRegistry");
      if (!workspace?.unarchiveSession) { sendJson(res, 501, { ok: false, error: "workspaceRegistry unavailable" }); return; }
      try {
        await workspace.unarchiveSession(sessionId);
        sendJson(res, 200, { ok: true, archived: false });
      } catch (error) {
        sendJson(res, 500, { ok: false, error: String(error.message || error) });
      }
      return;
    }

    // 统一交互应答入口：questions 用 answers，approval 用 decision。
    const answerRoute = url.pathname === `${PREFIX}/answer`
      || url.pathname === `${PREFIX}/approval`
      || url.pathname === `${PREFIX}/respond`;
    if (req.method === "POST" && answerRoute) {
      let body;
      try { body = await readJson(req); } catch (error) { sendJson(res, 400, { ok: false, error: String(error.message || error) }); return; }
      const sessionId = typeof body.sessionId === "string" ? body.sessionId : "";
      const callId = typeof body.callId === "string" ? body.callId : "";
      const answers = Array.isArray(body.answers)
        ? body.answers
        : Array.isArray(body.answer?.answers)
          ? body.answer.answers
          : [];
      const decision = body.decision === "allowed-once" ? "allowed-once" : body.decision === "rejected" ? "rejected" : "";
      if (!sessionId || !callId || (!answers.length && !decision)) {
        sendJson(res, 400, { ok: false, error: "sessionId, callId and answers or decision required" });
        return;
      }
      const key = `${sessionId}:${callId}`;
      if (decision && pendingApprovals.has(key)) {
        if (settlePending(pendingApprovals, key, decision, "question_done", sessionId, { callId })) {
          sendJson(res, 200, { ok: true, accepted: true });
          return;
        }
      }
      if (answers.length && pendingQuestions.has(key)) {
        if (settlePending(pendingQuestions, key, { answers }, "question_done", sessionId, { callId })) {
          sendJson(res, 200, { ok: true, accepted: true });
          return;
        }
      }
      try {
        const agents = ctx.get("agents");
        const userQuestions = ctx.get("userQuestions");
        const agent = agents?.get(sessionId);
        if (agent && userQuestions?.answer && answers.length) {
          const accepted = userQuestions.answer(agent, callId, { answers });
          sendJson(res, 200, { ok: true, accepted });
          return;
        }
        sendJson(res, 404, { ok: false, error: "interaction not found" });
      } catch (error) {
        sendJson(res, 409, { ok: false, error: String(error.message || error) });
      }
      return;
    }

    sendJson(res, 404, { ok: false, error: "not found" });
  }

  async function serve(req, res) {
    try { await handle(req, res); }
    catch {
      if (!res.headersSent) sendJson(res, 500, { ok: false, error: "gateway request failed" });
      else if (!res.writableEnded) res.end();
    }
  }
  const disposeRoute = ctx.webServer.register({ kind: "prefix", path: PREFIX, handler: serve });
  ctx.effect(() => () => disposeRoute());

  // 索引最新的 ask_user_question 工具调用，用于旧版 DSH 没有 wait.callId 时关联真实调用 id。
  const disposeSessionIndex = ctx.on("session/event", (session, event) => {
    if (streams.has(session?.id) && event.type === "tool/call" && event.data?.name === "ask_user_question" && typeof event.data?.callId === "string") {
      lastQuestionCallIds.set(session.id, event.data.callId);
    }
  }, { global: true });
  ctx.effect(() => () => disposeSessionIndex?.());

  // 全局监听提问 waterfall：不依赖 agent 查找时机，任何已连接的 yunai 会话都能收到并应答。
  const disposeQuestions = ctx.on("user-questions/request", (request, next) => {
    const sessionId = sessionIdOf(request);
    const senders = sessionId ? streams.get(sessionId) : undefined;
    if (!senders?.size) return next();
    const callId = request.wait?.callId
      || lastQuestionCallIds.get(sessionId)
      || `ask-${randomUUID()}`;
    lastQuestionCallIds.delete(sessionId);
    if (pendingQuestions.has(`${sessionId}:${callId}`)) return Promise.reject(new Error("question already pending"));
    const questions = normalizeQuestionsPayload(request.questions);
    const timed = Boolean(request.wait?.timed);
    const batch = { sessionId, callId, timed, questions };
    for (const send of senders) {
      // 旧版事件 + v2 interaction 信封并行发送；新扩展按 callId 去重。
      send("question", batch);
      send("interaction", buildInteractionEvent("question", sessionId, callId, { questions }, timed));
    }
    return new Promise((resolve, reject) => {
      const key = `${sessionId}:${callId}`;
      const abort = () => {
        pendingQuestions.delete(key);
        reject(new Error("question cancelled"));
      };
      if (request.signal?.aborted) { abort(); return; }
      request.signal?.addEventListener("abort", abort, { once: true });
      pendingQuestions.set(key, {
        resolve: (answer) => {
          request.signal?.removeEventListener("abort", abort);
          resolve(answer);
        },
        reject
      });
    });
  }, { prepend: true });
  ctx.effect(() => () => disposeQuestions?.());

  // 全局监听审批 waterfall：把 DSH 的任意审批表单转成 approval 交互。
  const disposeApprovals = ctx.on("approval/request", (request, next) => {
    const sessionId = sessionIdOf(request);
    const senders = sessionId ? streams.get(sessionId) : undefined;
    if (!senders?.size) return next();
    const callId = request.callId || `approval-${randomUUID()}`;
    if (pendingApprovals.has(`${sessionId}:${callId}`)) return Promise.reject(new Error("approval already pending"));
    const payload = {
      sessionId, callId,
      toolName: request.toolName,
      ...(request.reason === undefined ? {} : { reason: request.reason }),
      ...(request.displayReason === undefined ? {} : { displayReason: request.displayReason })
    };
    for (const send of senders) {
      send("approval", payload);
      send("interaction", buildInteractionEvent("approval", sessionId, callId, payload, false));
    }
    return new Promise((resolve, reject) => {
      const key = `${sessionId}:${callId}`;
      const abort = () => {
        pendingApprovals.delete(key);
        reject(new Error("approval cancelled"));
      };
      if (request.signal?.aborted) { abort(); return; }
      request.signal?.addEventListener("abort", abort, { once: true });
      pendingApprovals.set(key, {
        resolve: (decision) => {
          request.signal?.removeEventListener("abort", abort);
          resolve(decision);
        },
        reject
      });
    });
  }, { prepend: true });
  ctx.effect(() => () => disposeApprovals?.());

  // 桌面版 DSH 的 webServer 端口是随机的；standalonePort 提供一个固定端口，
  // 让扩展无需端口发现即可访问。仅绑定回环地址。
  const standalonePort = Number(config.standalonePort) || 0;
  if (standalonePort > 0) {
    const server = createServer(serve);
    server.on("error", error => console.error("[yunai] 本地网关监听失败：", error.code));
    server.listen(standalonePort, "127.0.0.1");
    ctx.effect(() => () => server.close());
  }
}
