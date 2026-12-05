import { describe, expect, it } from "vitest";
import { filterConversations, isFilterEmpty } from "./conversationFilter";

const items = [
  { id: "1", title: "A", action: "summarize" as const, hasFiles: true, charCount: 800 },
  { id: "2", title: "B", action: "translate" as const, hasFiles: false, charCount: 200 },
  { id: "3", title: "C", action: "summarize" as const, hasFiles: false, charCount: 5000 }
];

describe("内网对话高级过滤", () => {
  it("按动作过滤", () => {
    expect(filterConversations(items, { actions: ["summarize"] }).map((i) => i.id)).toEqual(["1", "3"]);
  });

  it("按是否含文件过滤", () => {
    expect(filterConversations(items, { hasFiles: true }).map((i) => i.id)).toEqual(["1"]);
  });

  it("按字数区间过滤", () => {
    expect(filterConversations(items, { minChars: 400, maxChars: 1000 }).map((i) => i.id)).toEqual(["1"]);
  });

  it("空过滤条件返回全部", () => {
    expect(filterConversations(items, {}).length).toBe(3);
    expect(isFilterEmpty({})).toBe(true);
    expect(isFilterEmpty({ actions: ["explain"] })).toBe(false);
  });
});
