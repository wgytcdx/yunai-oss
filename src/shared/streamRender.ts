import { stripImageData } from "./materialContext";

export function appendStreamFailure(text: string, error: string): string {
  return stripImageData(text.trim() ? `${text}\n\n[任务未完成] ${error}` : error);
}

export function takeUnicodePrefix(text: string, maxCharacters: number): string {
  if (maxCharacters <= 0) return "";
  let result = "";
  let count = 0;
  for (const character of text) {
    result += character;
    count += 1;
    if (count >= maxCharacters) break;
  }
  return result;
}
