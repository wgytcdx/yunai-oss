// 内网功能 14：页面摘要骨架（供内网 AI 上下文）
// 超长流程说明/规范正文直接喂给内网模型会超限；这里抽取标题+要点形成骨架摘要。
export interface DigestSection {
  heading: string;
  bullets: string[];
}

export interface PageDigest {
  title: string;
  sections: DigestSection[];
  charCount: number;
  truncated: boolean;
}

const HEADING_LINE = /^(?:#{1,6}\s+|第[0-9一二三四五六七八九十百]+[章节条]|[0-9]+[、.．])\s*(.+)$/u;

export function buildPageDigest(text: string, maxLength = 1600): PageDigest {
  const clean = text.replace(/\r\n/g, "\n").trim();
  const title = clean.split("\n").find((line) => line.trim())?.trim().slice(0, 80) ?? "";
  const sections: DigestSection[] = [];
  let current: DigestSection = { heading: "正文", bullets: [] };
  let titleConsumed = false;

  for (const rawLine of clean.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    if (!titleConsumed && line === title) {
      titleConsumed = true;
      continue;
    }
    const headingMatch = line.match(HEADING_LINE);
    if (headingMatch && line.length <= 60) {
      if (current.bullets.length || current.heading !== "正文") sections.push(current);
      current = { heading: headingMatch[1].slice(0, 60), bullets: [] };
      continue;
    }
    if (line.length >= 6 && current.bullets.length < 5) {
      current.bullets.push(line.slice(0, 120));
    }
  }
  if (current.bullets.length || current.heading !== "正文") sections.push(current);

  let rendered = renderDigest(title, sections);
  let truncated = false;
  if (rendered.length > maxLength) {
    truncated = true;
    // 逐段裁剪直到进入预算。
    while (renderDigest(title, sections).length > maxLength && sections.length > 1) {
      sections.pop();
    }
    while (renderDigest(title, sections).length > maxLength) {
      const last = sections[sections.length - 1];
      if (!last || !last.bullets.length) break;
      last.bullets.pop();
    }
    rendered = renderDigest(title, sections);
  }

  return { title, sections, charCount: rendered.length, truncated };
}

function renderDigest(title: string, sections: DigestSection[]): string {
  const lines = [`# ${title || "页面摘要"}`, ""];
  for (const section of sections) {
    lines.push(`## ${section.heading}`);
    for (const bullet of section.bullets) lines.push(`- ${bullet}`);
    lines.push("");
  }
  return lines.join("\n").trim();
}

export function renderPageDigest(digest: PageDigest): string {
  return renderDigest(digest.title, digest.sections);
}
