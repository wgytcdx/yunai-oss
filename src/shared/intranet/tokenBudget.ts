// 内网功能 3：内网文档字数与上下文预算估算
// 内网 AI 服务上下文有限，长流程说明/会议纪要容易超限。
// 该模块粗略估算字数与 token，并在超限时给出可裁剪的截断建议（保留首尾）。
export interface BudgetResult {
  chars: number;
  estimatedTokens: number;
  overBudget: boolean;
  keepHead: number;
  keepTail: number;
  suggestion: string;
}

// 中文约 1 字≈1 token，英文约 4 字符≈1 token；取偏保守的混合估算。
export function estimateTokens(text: string): number {
  const chinese = (text.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const rest = text.length - chinese;
  return Math.ceil(chinese * 1 + rest / 3.5);
}

export function evaluateBudget(text: string, maxTokens: number): BudgetResult {
  const chars = text.length;
  const estimatedTokens = estimateTokens(text);
  const overBudget = estimatedTokens > maxTokens;

  if (!overBudget) {
    return {
      chars,
      estimatedTokens,
      overBudget: false,
      keepHead: chars,
      keepTail: 0,
      suggestion: `约 ${estimatedTokens} tokens，在预算 ${maxTokens} 以内。`
    };
  }

  // 保留约 70% 开头、30% 结尾，跳过中段（通常是重复的细节）。
  const ratio = maxTokens / estimatedTokens;
  const keep = Math.max(0, Math.floor(chars * ratio * 0.95));
  const keepHead = Math.floor(keep * 0.7);
  const keepTail = keep - keepHead;
  return {
    chars,
    estimatedTokens,
    overBudget: true,
    keepHead,
    keepTail,
    suggestion: `约 ${estimatedTokens} tokens，超出预算 ${maxTokens}；建议保留开头 ${keepHead} 字与结尾 ${keepTail} 字，跳过中段。`
  };
}

export function truncateKeepEnds(text: string, keepHead: number, keepTail: number): string {
  if (keepHead + keepTail >= text.length) return text;
  const head = text.slice(0, Math.max(0, keepHead));
  const tail = keepTail > 0 ? text.slice(text.length - keepTail) : "";
  return `${head}\n……（此处省略中段 ${Math.max(0, text.length - keepHead - keepTail)} 字）……\n${tail}`;
}
