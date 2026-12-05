import { describe, expect, it } from "vitest";
import { normalizeSelection, selectionStats } from "./selectionNormalize";

describe("内网选区文本规范化", () => {
  it("合并软换行（上一行未以句末标点结尾）", () => {
    const out = normalizeSelection("这是一段被\n软换行截断的文字。");
    expect(out).toBe("这是一段被软换行截断的文字。");
  });

  it("保留句末换行不合并", () => {
    const out = normalizeSelection("第一段结束。\n第二段开始。");
    expect(out).toBe("第一段结束。\n第二段开始。");
  });

  it("统一项目符号并折叠多余空格", () => {
    const out = normalizeSelection("•   第一项\n•   第二项");
    expect(out).toBe("- 第一项\n- 第二项");
  });

  it("不合并列表项到上一段", () => {
    const out = normalizeSelection("说明文字\n- 列表项一");
    expect(out).toContain("说明文字\n- 列表项一");
  });

  it("统计字符与行数", () => {
    expect(selectionStats("第一行\n第二行")).toEqual({ chars: 7, lines: 2 });
  });
});
