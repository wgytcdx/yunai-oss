// 内网功能 4：内网回复清理（去残留标记、统一格式）
// 内网模型偶发输出思考残留、多余空行、英文装饰分隔线等，影响粘贴进 OA 汇报或 WPS 文档。
// 该模块对已完成回复做可选的保守清理，保持语义不变。
export interface CleanOptions {
  stripThinking?: boolean;
  collapseBlankLines?: boolean;
  normalizeBullets?: boolean;
  trimTrailingSpaces?: boolean;
}

export const DEFAULT_CLEAN_OPTIONS: CleanOptions = {
  stripThinking: true,
  collapseBlankLines: true,
  normalizeBullets: true,
  trimTrailingSpaces: true
};

export function cleanAssistantReply(text: string, options: CleanOptions = DEFAULT_CLEAN_OPTIONS): string {
  const opts = { ...DEFAULT_CLEAN_OPTIONS, ...options };
  let out = text.replace(/\r\n/g, "\n");

  if (opts.stripThinking) {
    // 去掉“已完成思考（用时 xx 秒）”等状态行与常见思考前缀。
    out = out.replace(/^\s*已完成思考（用时[^）]*）\s*$/gmu, "");
    out = out.replace(/^\s*(?:思考中|正在思考|让我想想)[：:].*$/gmu, "");
  }

  if (opts.normalizeBullets) {
    out = out.replace(/^(\s*)[•·●▪]\s+/gmu, "$1- ");
    out = out.replace(/^(\s*)[＊*]\s+/gmu, "$1- ");
  }

  if (opts.trimTrailingSpaces) {
    out = out.replace(/[ \t]+$/gmu, "");
    out = out.replace(/\n{0,2}[-=＝—_]{3,}\n{0,2}/gu, "\n\n");
  }

  if (opts.collapseBlankLines) {
    out = out.replace(/\n{3,}/g, "\n\n");
  }

  return out.trim();
}

export function isNearlyEmpty(text: string): boolean {
  return cleanAssistantReply(text).length === 0;
}
