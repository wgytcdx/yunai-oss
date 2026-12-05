// 内网功能 13：内网正文采集增强（去样板与重复）
// 内网 OA/WPS/内网 Git 正文常夹带重复的表头、页码、“打印时间”等样板行。
// 该模块对已采集文本做去样板与近重复行合并，保留段落结构。
const BOILERPLATE_PATTERNS: RegExp[] = [
  /^第\s*\d+\s*页\s*(共\s*\d+\s*页)?$/u,
  /^共\s*\d+\s*页$/u,
  /^(打印时间|打印日期|导出时间|更新时间|生成时间)[：:].*$/u,
  /^(版权所有|copyright|内部资料|请勿外传).*$/iu,
  /^(返回顶部|上一页|下一页|首页|末页)$/u,
  /^[\s\-—_=·.。*]+$/u
];

export function isBoilerplateLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  return BOILERPLATE_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function dedupeConsecutive(lines: string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    const prev = out[out.length - 1];
    if (prev !== undefined && prev.trim() === line.trim() && line.trim()) continue;
    out.push(line);
  }
  return out;
}

export interface BoostOptions {
  dropBoilerplate?: boolean;
  dedupe?: boolean;
}

export function boostPageText(text: string, options: BoostOptions = {}): string {
  const opts = { dropBoilerplate: true, dedupe: true, ...options };
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const filtered = opts.dropBoilerplate ? lines.filter((line) => !isBoilerplateLine(line)) : lines;
  const deduped = opts.dedupe ? dedupeConsecutive(filtered) : filtered;
  return deduped.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function boilerplateStats(text: string): { total: number; removed: number } {
  const lines = text.split("\n");
  const removed = lines.filter((line) => isBoilerplateLine(line)).length;
  return { total: lines.length, removed };
}
