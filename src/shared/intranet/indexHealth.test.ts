import { describe, expect, it } from "vitest";
import { checkIndexHealth, topExtensions } from "./indexHealth";
import type { NavigationSearchResult } from "../types";

const make = (id: string, url: string, extension?: string): NavigationSearchResult => ({
  id,
  source: "localFile" as const,
  title: id,
  url,
  extension
});

describe("内网本地索引健康检查", () => {
  it("统计文件类型分布", () => {
    const report = checkIndexHealth([
      make("1", "file:///a/report.pdf"),
      make("2", "file:///a/b.docx"),
      make("3", "file:///a/c.pdf")
    ]);
    expect(report.total).toBe(3);
    expect(report.byExtension[".pdf"]).toBe(2);
    expect(report.byExtension[".docx"]).toBe(1);
  });

  it("识别地址异常的失效项", () => {
    const report = checkIndexHealth([make("1", "not-a-url"), make("2", "https://oa.intranet/x")]);
    expect(report.staleCount).toBe(1);
    expect(report.suggestions.some((s) => s.includes("地址异常"))).toBe(true);
  });

  it("体积过大给清理建议", () => {
    const report = checkIndexHealth(Array.from({ length: 30 }, (_, i) => make(String(i), `file:///a/${i}.pdf`)), 40 * 1024 * 1024);
    expect(report.suggestions.some((s) => s.includes("体积"))).toBe(true);
  });

  it("单一类型过多给出目录提醒，空索引提示建立", () => {
    const report = checkIndexHealth(Array.from({ length: 25 }, (_, i) => make(String(i), `file:///a/${i}.md`)));
    expect(report.suggestions.some((s) => s.includes("几乎全是"))).toBe(true);
    expect(checkIndexHealth([]).suggestions.some((s) => s.includes("为空"))).toBe(true);
  });

  it("按数量取前若干类型", () => {
    const report = checkIndexHealth([make("1", "file:///a.pdf"), make("2", "file:///b.pdf"), make("3", "file:///c.md")]);
    expect(topExtensions(report, 1)[0]).toEqual({ ext: ".pdf", count: 2 });
  });
});
