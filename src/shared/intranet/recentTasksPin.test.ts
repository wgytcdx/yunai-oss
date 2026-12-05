import { describe, expect, it } from "vitest";
import { pinnedCount, rankRecentTasks, togglePin } from "./recentTasksPin";

const base = [
  { id: "a", action: "summarize" as const, title: "总结A", sourceText: "x", createdAt: 100, pinned: false },
  { id: "b", action: "translate" as const, title: "翻译B", sourceText: "y", createdAt: 300, pinned: false },
  { id: "c", action: "explain" as const, title: "解释C", sourceText: "z", createdAt: 200, pinned: true }
];

describe("内网最近任务固定与排序", () => {
  it("固定项置顶，其余按时间倒序", () => {
    const ranked = rankRecentTasks(base);
    expect(ranked.map((t) => t.id)).toEqual(["c", "b", "a"]);
  });

  it("切换固定状态", () => {
    const next = togglePin(base, "a");
    expect(next.find((t) => t.id === "a")?.pinned).toBe(true);
    expect(pinnedCount(next)).toBe(2);
  });

  it("遵守最大数量", () => {
    expect(rankRecentTasks(base, 2)).toHaveLength(2);
  });
});
