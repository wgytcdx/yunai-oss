// 内网功能 20：本地索引健康检查
// 内网本地文件夹搜索索引可能积累失效项、体积过大或全是某一类文件。
// 该模块统计文件类型分布、疑似失效项与体积，给出清理建议。
import type { NavigationSearchResult } from "../types";

export interface IndexHealthReport {
  total: number;
  byExtension: Record<string, number>;
  staleCount: number;
  totalBytes?: number;
  suggestions: string[];
}

export function checkIndexHealth(results: NavigationSearchResult[], totalBytes?: number): IndexHealthReport {
  const byExtension: Record<string, number> = {};
  let staleCount = 0;

  for (const result of results) {
    const ext = (result.extension || extractExt(result.url) || "unknown").toLowerCase();
    byExtension[ext] = (byExtension[ext] ?? 0) + 1;
    if (!result.url || !/^(https?|file):\/\//i.test(result.url)) staleCount += 1;
  }

  const suggestions: string[] = [];
  if (staleCount > 0) suggestions.push(`发现 ${staleCount} 条地址异常，建议清理或重新索引。`);
  if (totalBytes !== undefined && totalBytes > 30 * 1024 * 1024) {
    suggestions.push(`索引体积约 ${(totalBytes / 1024 / 1024).toFixed(1)}MB，偏大，建议缩小索引目录或清理。`);
  }
  const types = Object.keys(byExtension);
  if (types.length === 1 && results.length > 20) {
    suggestions.push(`索引几乎全是 ${types[0]} 文件，请确认是否选错了目录。`);
  }
  if (!results.length) suggestions.push("本地索引为空，可在设置页选择本地文件夹建立索引。");

  return { total: results.length, byExtension, staleCount, totalBytes, suggestions };
}

export function topExtensions(report: IndexHealthReport, limit = 5): Array<{ ext: string; count: number }> {
  return Object.entries(report.byExtension)
    .map(([ext, count]) => ({ ext, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

function extractExt(url: string): string | null {
  const match = url.match(/\.([a-z0-9]{1,8})(?:[?#]|$)/iu);
  return match ? `.${match[1].toLowerCase()}` : null;
}
