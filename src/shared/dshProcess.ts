import type { DshToolEvent } from "./types";

export type DshProcessStatus = "streaming" | "done" | "error" | "stopped";

const TOOL_ACTIVITY_LABELS: Record<string, string> = {
  tracking_status: "查看任务状态",
  yunai_read_page: "读取网页",
  bash: "执行命令",
  shell: "执行命令",
  exec: "执行命令",
  exec_command: "执行命令",
  run_command: "执行命令",
  read: "读取文件",
  read_file: "读取文件",
  read_image: "读取图片",
  write: "写入文件",
  write_file: "写入文件",
  edit: "修改文件",
  edit_file: "修改文件",
  apply_patch: "修改文件",
  search: "搜索代码",
  grep: "搜索代码",
  glob: "搜索代码",
  code: "运行代码",
  run_code: "运行代码",
  web_search: "搜索网页",
  web_fetch: "访问网页",
  fetch: "访问网页",
  update_plan: "更新计划",
  plan: "更新计划",
  ask_user_question: "向用户提问"
};

export function labelForTool(name: string): string {
  if (Object.hasOwn(TOOL_ACTIVITY_LABELS, name)) return TOOL_ACTIVITY_LABELS[name];
  if (name === "subagent" || name.startsWith("subagent_")) return "委派子任务";
  return "调用工具";
}

/** 网关结果通常只有调用编号和输出；保留同一步骤的工具名称与参数。 */
export function mergeToolEvent(events: DshToolEvent[], event: DshToolEvent): DshToolEvent[] {
  const index = event.callId ? events.findIndex(item => item.callId === event.callId) : -1;
  if (index < 0) return [...events, event];
  const next = events.slice(), previous = events[index];
  next[index] = { ...previous, ...event, name: event.name ?? previous.name, args: event.args ?? previous.args, result: event.result ?? previous.result };
  return next;
}

/**
 * 按 DSH 的过程摘要习惯，把工具调用归并成简短的一行说明。
 * 按 callId 去重，避免同一调用的参数/结果重复计数。
 */
export function summarizeDshProcess(events: DshToolEvent[], questionCount = 0): string {
  const seenCallIds = new Set<string>();
  const labels: string[] = [];
  const add = (label: string) => {
    if (!labels.includes(label)) labels.push(label);
  };

  for (const event of events) {
    if (!event.name) continue;
    const key = event.callId || `${event.name}:${event.args ?? ""}`;
    if (seenCallIds.has(key)) continue;
    seenCallIds.add(key);
    add(labelForTool(event.name));
  }

  if (questionCount > 0) add("向用户提问");

  const visible = labels.slice(0, 3);
  return visible.join("，") + (labels.length > 3 ? "等" : "");
}

/** 把一轮耗时格式化成 DSH 的“1 分 32 秒 / 8 秒”样式。 */
export function formatDshProcessDuration(durationMs: number | undefined): string {
  if (durationMs === undefined || !Number.isFinite(durationMs) || durationMs <= 0) return "";
  const totalSeconds = Math.max(1, Math.round(durationMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes} 分 ${seconds} 秒` : `${seconds} 秒`;
}

/** 过程区的标题：完成后显示“已完成，用时 X”，其余状态保留可辨识的状态文案。 */
export function dshProcessTitle(status: DshProcessStatus, durationMs?: number): string {
  if (status === "streaming") return "执行中…";
  if (status === "error") return "处理失败";
  if (status === "stopped") return "已停止";
  const duration = formatDshProcessDuration(durationMs);
  return duration ? `已完成，用时 ${duration}` : "已完成";
}

/** 只有进行中 / 失败 / 停止的回合保持展开；正常完成后默认折叠过程，只留最终文案。 */
export function shouldKeepDshProcessOpen(status: DshProcessStatus): boolean {
  return status !== "done";
}
