import type { AssistantContextFile } from "./types";
import { estimateTokens } from "./intranet/tokenBudget";

export type AssistantSourcePresentation =
  | { kind: "files"; names: string[] }
  | { kind: "text"; text: string }
  | { kind: "empty" };

export function buildAssistantFileContext(files: AssistantContextFile[], maxLength = 12000): string {
  return files
    .map((file) => `${assistantContextHeader(file)}${file.content.trim()}`)
    .join("\n\n")
    .slice(0, maxLength);
}

function assistantContextHeader(file: AssistantContextFile): string {
  return file.sourceUrl ? `[网页：${file.name}]\n来源：${file.sourceUrl}\n` : `[文件：${file.name}]\n`;
}

export function includedContextCharacters(files: AssistantContextFile[], id: string, maxLength = 12000): number {
  let remaining = maxLength;
  for (const [index, file] of files.entries()) {
    remaining -= (index ? 2 : 0) + assistantContextHeader(file).length;
    const included = Math.max(0, Math.min(file.content.trim().length, remaining));
    if (file.id === id) return included;
    remaining -= file.content.trim().length;
  }
  return 0;
}

export function resolveAssistantSourcePresentation(
  sourceText: string,
  files: AssistantContextFile[] | undefined
): AssistantSourcePresentation {
  if (files?.length) return { kind: "files", names: files.map((file) => file.name) };
  if (sourceText.trim()) return { kind: "text", text: sourceText };
  return { kind: "empty" };
}

export function describeAssistantContext(text: string, files: AssistantContextFile[] = [], maxLength = 12000): string {
  const complete = files.length ? buildAssistantFileContext(files, Infinity) : text;
  const included = files.length ? complete.slice(0, maxLength) : complete;
  const size = `${included.length} 字，约 ${estimateTokens(included)} tokens`;
  return complete.length > included.length
    ? `已选资料共 ${complete.length} 字，本次按文件顺序读取前 ${size}，超出部分未发送。`
    : `本次材料 ${size}。`;
}
