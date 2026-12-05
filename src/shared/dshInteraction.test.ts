import { describe, expect, it } from "vitest";
import {
  buildDshAnswers,
  dshInteractionTitle,
  hasDshAnswer,
  mergeDshInteractionBatch,
  normalizeDshInteraction,
  normalizeDshQuestion,
  normalizeDshQuestions
} from "./dshInteraction";

describe("DSH 交互归一化", () => {
  it("保留输入框问题：没有 options 时仍生成可渲染问题", () => {
    const question = normalizeDshQuestion({ id: "nickname", question: "请输入你的昵称。" });
    expect(question).toMatchObject({ id: "nickname", question: "请输入你的昵称。" });
    expect(question?.options).toBeUndefined();
  });

  it("保留 detail、intent 与未知扩展字段，供计划审阅等交互使用", () => {
    const [question] = normalizeDshQuestions({
      questions: [{
        id: "plan-review",
        header: "Plan review",
        question: "Approve this plan and leave plan mode?",
        detail: "# 计划\n\n- 第一步",
        intent: { kind: "plan-review", approve: "Approve" },
        futureField: { nested: true },
        options: [{ label: "Approve", description: "Leave plan mode." }, { label: "Keep planning" }]
      }]
    });
    expect(question.detail).toBe("# 计划\n\n- 第一步");
    expect(question.intent).toEqual({ kind: "plan-review", approve: "Approve" });
    expect(question.futureField).toEqual({ nested: true });
    expect(question.options?.map((option) => option.label)).toEqual(["Approve", "Keep planning"]);
  });

  it("兼容单问题对象、字符串选项和 snake_case 字段", () => {
    const [question] = normalizeDshQuestions({
      id: "mode",
      prompt: "选择模式",
      multi_select: true,
      choices: ["快速", { value: "完整", detail: "更慢但更全面" }],
      inputType: "textarea",
      placeholder: "可补充说明"
    });
    expect(question.question).toBe("选择模式");
    expect(question.multiSelect).toBe(true);
    expect(question.options?.map((option) => option.label)).toEqual(["快速", "完整"]);
    expect(question.options?.[1]).toMatchObject({ label: "完整", description: "更慢但更全面" });
    expect(question.input).toMatchObject({ type: "textarea", placeholder: "可补充说明", multiline: true });
  });

  it("解析网关 v2 interaction 信封并保留原始 payload", () => {
    const batch = normalizeDshInteraction({
      protocol: "dsh-interaction/1",
      sessionId: "session-1",
      interactionId: "call-1",
      kind: "question",
      timed: true,
      payload: {
        questions: [{ id: "q1", question: "请输入项目名", detail: "用于初始化配置" }],
        future: "keep-me"
      }
    });
    expect(batch).toMatchObject({
      protocol: "dsh-interaction/1",
      kind: "question",
      sessionId: "session-1",
      callId: "call-1",
      timed: true
    });
    expect(batch?.questions[0]).toMatchObject({ id: "q1", question: "请输入项目名", detail: "用于初始化配置" });
    expect(batch?.payload).toEqual({
      questions: [{ id: "q1", question: "请输入项目名", detail: "用于初始化配置" }],
      future: "keep-me"
    });
  });

  it("使用 intent.display 的本地化文案作为问题与详情", () => {
    const [question] = normalizeDshQuestions({
      id: "auth",
      question: "Allow this tool?",
      intent: {
        kind: "approval",
        approve: "允许",
        reject: "拒绝",
        display: {
          question: { zh: "允许该工具执行吗？", en: "Allow this tool?" },
          detail: { zh: "将读取工作区文件。" }
        }
      }
    });
    expect(question.question).toBe("允许该工具执行吗？");
    expect(question.detail).toBe("将读取工作区文件。");
  });

  it("识别 approval 交互并给出授权标题", () => {
    const batch = normalizeDshInteraction({
      sessionId: "session-1",
      interactionId: "approval-1",
      kind: "approval",
      payload: {
        toolName: "bash",
        reason: "需要写入工作区文件",
        displayReason: "bash 请求写入权限"
      }
    });
    expect(batch).toMatchObject({ kind: "approval", callId: "approval-1", toolName: "bash" });
    expect(dshInteractionTitle(batch!)).toBe("bash 请求写入权限");
  });

  it("无法识别的问题不会伪造空卡片", () => {
    expect(normalizeDshInteraction({ kind: "question", payload: {} })).toBeNull();
  });
});

describe("DSH 回答构建", () => {
  it("单选时 custom 覆盖选项，多选时 custom 补充选项", () => {
    const answers = buildDshAnswers(
      [
        { id: "single", question: "单选" },
        { id: "multi", question: "多选", multiSelect: true },
        { id: "input", question: "输入" }
      ],
      {
        single: { selected: ["A"], custom: "其他" },
        multi: { selected: ["A", "B"], custom: "补充" },
        input: { selected: [], custom: "纯文本" }
      }
    );
    expect(answers).toEqual([
      { id: "single", selected: [], custom: "其他" },
      { id: "multi", selected: ["A", "B"], custom: "补充" },
      { id: "input", selected: [], custom: "纯文本" }
    ]);
  });

  it("空白输入不产生 custom，并识别未填写项", () => {
    expect(buildDshAnswers([{ id: "q", question: "问题" }], { q: { selected: [], custom: "   " } }))
      .toEqual([{ id: "q", selected: [] }]);
    expect(hasDshAnswer({ selected: [], custom: "  " })).toBe(false);
    expect(hasDshAnswer({ selected: ["A"], custom: "" })).toBe(true);
  });
});

describe("交互批次合并", () => {
  it("同一 callId 的 question 与 interaction 事件合并为一张卡片", () => {
    let batches = mergeDshInteractionBatch([], {
      kind: "question",
      callId: "call-1",
      questions: [{ id: "q1", question: "请输入" }]
    });
    batches = mergeDshInteractionBatch(batches, {
      protocol: "dsh-interaction/1",
      kind: "question",
      callId: "call-1",
      questions: [{ id: "q1", question: "请输入", detail: "补充说明" }],
      payload: { questions: [{ id: "q1", question: "请输入", detail: "补充说明" }] }
    });
    expect(batches).toHaveLength(1);
    expect(batches[0].protocol).toBe("dsh-interaction/1");
    expect(batches[0].questions[0].detail).toBe("补充说明");
    expect(batches[0].submitted).toBe(false);
  });

  it("保留已提交状态，不被迟到事件重置", () => {
    const batches = mergeDshInteractionBatch([{ callId: "call-1", questions: [], submitted: true }], {
      kind: "question",
      callId: "call-1",
      questions: [{ id: "q1", question: "问题" }]
    });
    expect(batches[0].submitted).toBe(true);
    expect(batches[0].questions).toHaveLength(1);
  });
});
