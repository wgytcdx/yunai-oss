// 内网功能 7：最近任务固定与优先级排序
// 内网用户常反复处理同一类任务（如同一系统的“总结”“翻译”），
// 支持把常用任务固定（pin）到顶部，并按最近使用时间排序。
import type { SelectionAction } from "../types";

export interface PinnableTask {
  id: string;
  action: SelectionAction;
  title: string;
  sourceText: string;
  createdAt: number;
  pinned?: boolean;
}

export interface RankedTask extends PinnableTask {
  pinned: boolean;
}

export function rankRecentTasks(tasks: PinnableTask[], max = 8): RankedTask[] {
  const normalized = tasks.map((task) => ({ ...task, pinned: Boolean(task.pinned) }));
  normalized.sort((a, b) => {
    if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
    return b.createdAt - a.createdAt;
  });
  return normalized.slice(0, max);
}

export function togglePin(tasks: PinnableTask[], id: string): PinnableTask[] {
  return tasks.map((task) => (task.id === id ? { ...task, pinned: !task.pinned } : task));
}

export function pinnedCount(tasks: PinnableTask[]): number {
  return tasks.filter((task) => task.pinned).length;
}
