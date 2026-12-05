import { describe, expect, it } from "vitest";
import { appendStreamFailure, takeUnicodePrefix } from "./streamRender";

describe("stream rendering", () => {
  it("keeps a partial answer when the task fails and marks it incomplete", () => {
    const result = appendStreamFailure("已收到的事实和数字", "连接中断，取消未确认");
    expect(result).toContain("已收到的事实和数字");
    expect(result).toContain("[任务未完成]");
    expect(result).toContain("取消未确认");
    expect(appendStreamFailure("", "网关不可用")).toBe("网关不可用");
  });
  it("removes image bytes from a partial answer and its error before display", () => {
    const image = "data:image/png;base64,iVBORw0KGgo=";
    expect(appendStreamFailure(`partial ${image}`, `HTTP 400: rejected ${image}`))
      .toBe("partial [图片数据已省略]\n\n[任务未完成] HTTP 400: rejected [图片数据已省略]");
  });
  it("consumes a bounded multi-character batch without splitting Unicode", () => {
    expect(takeUnicodePrefix("你好🌟后续内容", 3)).toBe("你好🌟");
    expect(takeUnicodePrefix("abcdef", 3)).toBe("abc");
    expect(takeUnicodePrefix("abcdef", 0)).toBe("");
  });
});
