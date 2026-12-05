import { describe, expect, it } from "vitest";
import {
  dshProcessTitle,
  formatDshProcessDuration,
  shouldKeepDshProcessOpen,
  summarizeDshProcess
} from "./dshProcess";
import type { DshToolEvent } from "./types";

function call(callId: string, name: string, args = "{}"): DshToolEvent {
  return { callId, name, args, status: "call" };
}

function result(callId: string): DshToolEvent {
  return { callId, status: "result", result: "ok" };
}

describe("DSH 过程摘要", () => {
  it("按工具类型归并成一行，并忽略重复的结果事件", () => {
    const events = [
      call("1", "bash", '{"command":"ls"}'),
      result("1"),
      call("2", "bash", '{"command":"pwd"}'),
      result("2"),
      call("3", "read_file"),
      result("3"),
      call("4", "ask_user_question")
    ];
    expect(summarizeDshProcess(events)).toBe("执行命令，读取文件，向用户提问");
  });

  it("合并没有对应工具事件的提问卡片", () => {
    expect(summarizeDshProcess([call("1", "bash")], 1)).toBe("执行命令，向用户提问");
  });

  it("最多保留三类活动并追加“等”", () => {
    const events = [
      call("1", "bash"),
      call("2", "read"),
      call("3", "web_search"),
      call("4", "update_plan"),
      call("5", "unknown_tool")
    ];
    expect(summarizeDshProcess(events)).toBe("执行命令，读取文件，搜索网页等");
  });

  it("识别子智能体与通用工具", () => {
    expect(summarizeDshProcess([call("1", "subagent_fork"), call("2", "mcp__demo")])).toBe("委派子任务，调用工具");
  });
});

describe("DSH 过程折叠状态", () => {
  it("完成后默认折叠，进行中、失败与停止保持展开", () => {
    expect(shouldKeepDshProcessOpen("streaming")).toBe(true);
    expect(shouldKeepDshProcessOpen("done")).toBe(false);
    expect(shouldKeepDshProcessOpen("error")).toBe(true);
    expect(shouldKeepDshProcessOpen("stopped")).toBe(true);
  });

  it("完成后标题显示 DSH 风格的用时", () => {
    expect(dshProcessTitle("done", 92_000)).toBe("已完成，用时 1 分 32 秒");
    expect(dshProcessTitle("done", 8_400)).toBe("已完成，用时 8 秒");
    expect(dshProcessTitle("done")).toBe("已完成");
    expect(dshProcessTitle("streaming")).toBe("执行中…");
    expect(dshProcessTitle("error")).toBe("处理失败");
    expect(dshProcessTitle("stopped")).toBe("已停止");
  });

  it("不足一秒按一秒显示，非法时长不显示数字", () => {
    expect(formatDshProcessDuration(120)).toBe("1 秒");
    expect(formatDshProcessDuration(0)).toBe("");
    expect(formatDshProcessDuration(Number.NaN)).toBe("");
  });
});
