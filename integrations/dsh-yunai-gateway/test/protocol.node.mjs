import assert from "node:assert/strict";
import { test } from "node:test";
import { buildInteractionEvent, normalizeQuestionsPayload } from "../index.js";

test("normalizeQuestionsPayload 原样保留 detail、intent 与未来字段", () => {
  const source = [{
    id: "plan-review",
    header: "Plan review",
    question: "Approve this plan?",
    detail: "# 计划\n\n- 第一步",
    intent: { kind: "plan-review", approve: "Approve" },
    futureField: { nested: true },
    options: [{ label: "Approve", description: "Leave plan mode.", extra: 1 }, { label: "Keep planning" }]
  }];
  const questions = normalizeQuestionsPayload(source);
  assert.deepEqual(questions, source);
  assert.notEqual(questions[0], source[0]);
  assert.notEqual(questions[0].options[0], source[0].options[0]);
});

test("normalizeQuestionsPayload 忽略非对象项并兼容空值", () => {
  assert.deepEqual(normalizeQuestionsPayload(undefined), []);
  assert.deepEqual(normalizeQuestionsPayload([null, "x", { id: "q", question: "hi" }]), [{ id: "q", question: "hi" }]);
});

test("buildInteractionEvent 输出稳定的 v2 信封", () => {
  const event = buildInteractionEvent("question", "session-1", "call-1", { questions: [{ id: "q", question: "hi" }] }, true);
  assert.deepEqual(event, {
    protocol: "dsh-interaction/1",
    sessionId: "session-1",
    interactionId: "call-1",
    kind: "question",
    timed: true,
    payload: { questions: [{ id: "q", question: "hi" }] }
  });
});
