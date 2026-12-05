// 内网功能 16：选区文本规范化
// 从 OA/WPS 复制出的选区常带多余空格、软换行（行尾单个换行其实是同一段）、页眉页脚残片。
// 规范化后便于内网 AI 准确理解，也便于粘贴进文档。
export interface NormalizeSelectionOptions {
  collapseSpaces?: boolean;
  mergeSoftWraps?: boolean;
  stripBulletArtifacts?: boolean;
}

export const DEFAULT_SELECTION_OPTIONS: NormalizeSelectionOptions = {
  collapseSpaces: true,
  mergeSoftWraps: true,
  stripBulletArtifacts: true
};

const ENDS_WITH_SENTENCE = /[。！？；：.!?;:”’）)\]】]$/u;

export function normalizeSelection(text: string, options: NormalizeSelectionOptions = DEFAULT_SELECTION_OPTIONS): string {
  const opts = { ...DEFAULT_SELECTION_OPTIONS, ...options };
  let out = text.replace(/\r\n/g, "\n").replace(/\u00a0/g, " ");

  if (opts.stripBulletArtifacts) {
    out = out.replace(/^[\u2022\u00b7\u25cf\u25aa\u25a0\u25c6]\s*/gmu, "- ");
    out = out.replace(/^\s*[-*+]\s*$/gmu, "");
  }

  if (opts.collapseSpaces) {
    out = out.replace(/[ \t]{2,}/g, " ");
    out = out.replace(/[ \t]+$/gmu, "");
  }

  if (opts.mergeSoftWraps) {
    const lines = out.split("\n");
    const merged: string[] = [];
    for (const line of lines) {
      const prev = merged[merged.length - 1];
      const isBullet = /^\s*(?:-|\d+[、.．])\s/.test(line);
      if (prev !== undefined && prev.trim() && !isBullet && !ENDS_WITH_SENTENCE.test(prev)) {
        // 上一行未以句末标点结尾且当前行是普通文本 => 软换行，合并
        merged[merged.length - 1] = `${prev.trimEnd()}${line.trim()}`;
      } else {
        merged.push(line);
      }
    }
    out = merged.join("\n");
  }

  return out.replace(/\n{3,}/g, "\n\n").trim();
}

export function selectionStats(text: string): { chars: number; lines: number } {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  return { chars: normalized.length, lines: normalized ? normalized.split("\n").length : 0 };
}
