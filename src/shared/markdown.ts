import MarkdownIt from "markdown-it";
import { prepareMarkdownImages, prepareMarkdownLinks } from "./markdownLinks";

const md = new MarkdownIt("commonmark", { html: false, linkify: true })
  .enable(["table", "strikethrough", "linkify"]);

// 仅列表项开头的未转义 [x] / [ ] 是任务标记，其他位置保留原文。
md.core.ruler.after("inline", "task-checkbox", state => {
  state.tokens.forEach((inline, i, tokens) => {
    if (inline.type !== "inline" || tokens[i - 1]?.type !== "paragraph_open" ||
        tokens[i - 2]?.type !== "list_item_open" || !/^\[[ xX]\][ \t]+/.test(inline.content)) return;
    const first = inline.children?.[0];
    if (first?.type !== "text") return;
    tokens[i - 2].attrJoin("class", "yunai-md-task");
    const checked = inline.content[1] !== " ";
    first.content = first.content.replace(/^\[[ xX]\][ \t]+/, "");
    const checkbox = new state.Token("html_inline", "", 0);
    checkbox.content = checked ? '<input type="checkbox" disabled checked> ' : '<input type="checkbox" disabled> ';
    inline.children!.unshift(checkbox);
  });
});

function renderMarkdownTokens(
  tokens: ReturnType<typeof md.parse>,
  env: Record<string, unknown>,
  usedHeadings?: ReadonlySet<string>
): HTMLElement {
  const root = document.createElement("div");
  root.className = "yunai-md";
  // 模板内容不加载远程资源。原文 HTML 由解析器转义，只插入解析器生成的标签。
  const template = document.createElement("template");
  template.innerHTML = md.renderer.render(tokens, md.options, env);
  prepareMarkdownImages(template.content);
  root.append(template.content);
  prepareMarkdownLinks(root, usedHeadings);

  for (const pre of root.querySelectorAll("pre")) {
    const code = pre.firstElementChild;
    if (code?.tagName === "CODE") pre.replaceWith(codeBlock(code.textContent ?? "", code.className.replace(/^language-/, "")));
  }
  for (const table of root.querySelectorAll("table")) {
    const wrap = document.createElement("div");
    wrap.className = "yunai-md-table-wrap";
    table.replaceWith(wrap);
    wrap.append(table);
  }
  return root;
}

export function renderMarkdown(source: string): HTMLElement {
  const env: Record<string, unknown> = {};
  const tokens = md.parse(source, env);
  return renderMarkdownTokens(tokens, env);
}

function codeBlock(code: string, info: string): HTMLElement {
  const block = document.createElement("div");
  block.className = "yunai-code-block";
  const header = document.createElement("div");
  header.className = "yunai-code-header";
  const language = document.createElement("span");
  language.textContent = info.trim().split(/\s+/u)[0] || "代码";
  const copyButton = document.createElement("button");
  copyButton.type = "button";
  copyButton.className = "yunai-code-copy";
  copyButton.dataset.codeCopy = "";
  copyButton.title = "复制代码";
  copyButton.setAttribute("aria-label", "复制代码");
  copyButton.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke-width="1.8"><rect x="9" y="9" width="10" height="12" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1"></path></svg><span>复制</span>`;
  const pre = document.createElement("pre");
  const codeElement = document.createElement("code");
  codeElement.textContent = code.replace(/\n$/, "");
  pre.append(codeElement);
  header.append(language, copyButton);
  block.append(header, pre);
  return block;
}

interface MarkdownStreamState {
  lastText: string;
  frozenOffset: number;
  frozenCount: number;
  frozenHeadings: Set<string>;
}

const streamStates = new WeakMap<HTMLElement, MarkdownStreamState>();

const REF_DEF_RE = /^[ \t]{0,3}\[[^\]]+\]:/m;
const UNSAFE_BOUNDARY_RE = /^[ \t]*(?:[=-]+(?:\s|$)|\s{4}|\t)/;

function isFenceBalanced(text: string): boolean {
  let openFence: { char: string; len: number } | null = null;
  for (const line of text.split("\n")) {
    const match = line.match(/^[ \t]{0,3}(`{3,}|~{3,})(.*)$/);
    if (!match) continue;
    const marker = match[1];
    const rest = match[2];
    if (!openFence) {
      if (marker[0] === "`" && rest.includes("`")) continue;
      openFence = { char: marker[0], len: marker.length };
    } else if (marker[0] === openFence.char && marker.length >= openFence.len && !rest.trim()) {
      openFence = null;
    }
  }
  return openFence === null;
}

function patchBlockInPlace(old: Element, child: Element): boolean {
  if (old.tagName === child.tagName && old.firstChild instanceof Text && old.childNodes.length === 1 &&
      child.childNodes.length === 1 && child.firstChild instanceof Text && child.firstChild.data.startsWith(old.firstChild.data)) {
    old.firstChild.appendData(child.firstChild.data.slice(old.firstChild.length));
    return true;
  }
  if ((old.tagName === "UL" || old.tagName === "OL") && old.tagName === child.tagName &&
      old.getAttribute("start") === child.getAttribute("start") && child.children.length >= old.children.length) {
    const nextItems = Array.from(child.children);
    nextItems.forEach((nextItem, index) => {
      const oldItem = old.children[index];
      if (!oldItem) {
        old.append(nextItem, "\n");
      } else if (!oldItem.isEqualNode(nextItem)) {
        if (!patchBlockInPlace(oldItem, nextItem)) {
          oldItem.replaceWith(nextItem);
        }
      }
    });
    return true;
  }
  if (old.classList.contains("yunai-code-block") && child.classList.contains("yunai-code-block")) {
    const oldLang = old.querySelector(".yunai-code-header > span");
    const newLang = child.querySelector(".yunai-code-header > span");
    const oldCode = old.querySelector("pre > code");
    const newCode = child.querySelector("pre > code");
    if (oldLang && newLang && oldCode && newCode) {
      if (oldLang.textContent !== newLang.textContent) oldLang.textContent = newLang.textContent;
      const oldPre = old.querySelector("pre");
      const scrollLeft = oldPre?.scrollLeft ?? 0;
      const scrollTop = oldPre?.scrollTop ?? 0;
      if (oldCode.firstChild instanceof Text && oldCode.childNodes.length === 1 &&
          newCode.firstChild instanceof Text && newCode.firstChild.data.startsWith(oldCode.firstChild.data)) {
        oldCode.firstChild.appendData(newCode.firstChild.data.slice(oldCode.firstChild.length));
      } else {
        oldCode.textContent = newCode.textContent;
      }
      if (oldPre) {
        oldPre.scrollLeft = scrollLeft;
        oldPre.scrollTop = scrollTop;
      }
      return true;
    }
  }
  if (old.classList.contains("yunai-md-table-wrap") && child.classList.contains("yunai-md-table-wrap")) {
    const scrollLeft = old.scrollLeft;
    const scrollTop = old.scrollTop;
    const nextTable = child.firstElementChild;
    if (nextTable) {
      old.replaceChildren(nextTable);
      old.scrollLeft = scrollLeft;
      old.scrollTop = scrollTop;
      return true;
    }
  }
  return false;
}

function reconcileRange(current: HTMLElement, startIndex: number, nextChildren: Element[]): void {
  nextChildren.forEach((child, offset) => {
    const index = startIndex + offset;
    const old = current.children[index];
    if (!old) {
      current.append(child);
    } else if (!old.isEqualNode(child)) {
      if (!patchBlockInPlace(old, child)) {
        old.replaceWith(child);
      }
    }
  });
  const targetLength = startIndex + nextChildren.length;
  while (current.children.length > targetLength) {
    current.lastElementChild!.remove();
  }
}

function computeLineStarts(text: string): number[] {
  const starts = [0];
  const re = /\r\n?|\n/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text)) !== null) {
    starts.push(match.index + match[0].length);
  }
  return starts;
}

function collectHeadings(element: Element, target: Set<string>): void {
  if (element instanceof HTMLElement && element.dataset.mdHeading) {
    target.add(element.dataset.mdHeading);
  }
  for (const heading of element.querySelectorAll<HTMLElement>("[data-md-heading]")) {
    if (heading.dataset.mdHeading) target.add(heading.dataset.mdHeading);
  }
}

export function updateMarkdown(container: HTMLElement, text: string): void {
  const prev = streamStates.get(container);
  let current = container.querySelector<HTMLElement>(".yunai-md");
  if (prev && prev.lastText === text && current) return;

  if (!current) {
    current = document.createElement("div");
    current.className = "yunai-md";
    container.replaceChildren(current);
  }

  const canReuseFrozen = Boolean(prev && text.startsWith(prev.lastText));
  let frozenOffset = canReuseFrozen ? prev!.frozenOffset : 0;
  let frozenCount = canReuseFrozen ? prev!.frozenCount : 0;
  const frozenHeadings = canReuseFrozen ? new Set(prev!.frozenHeadings) : new Set<string>();

  if (frozenOffset > 0) {
    const tailSinceFrozen = text.slice(frozenOffset);
    if (REF_DEF_RE.test(tailSinceFrozen) || UNSAFE_BOUNDARY_RE.test(tailSinceFrozen)) {
      frozenOffset = 0;
      frozenCount = 0;
      frozenHeadings.clear();
    }
  }

  const tail = text.slice(frozenOffset);
  const env: Record<string, unknown> = {};
  const tokens = md.parse(tail, env);
  const next = renderMarkdownTokens(tokens, env, frozenHeadings);
  const nextChildren = Array.from(next.children);
  reconcileRange(current, frozenCount, nextChildren);

  // 长流式输出期间通过单次 token.map 行号表冻结安全闭合的前置块，避免 O(N^2) 全文重解析。
  const minAdvance = frozenOffset === 0 ? 400 : 600;
  if (text.length > 1600 && !REF_DEF_RE.test(text) && tail.length > minAdvance + 200) {
    const topBlocks = tokens.filter(
      (token) => token.level === 0 && token.nesting >= 0 && token.type !== "inline" && Array.isArray(token.map)
    );
    if (topBlocks.length > 1 && topBlocks.length === nextChildren.length) {
      const lineStarts = computeLineStarts(tail);
      for (let k = topBlocks.length - 1; k >= 1; k -= 1) {
        const prevEndLine = topBlocks[k - 1].map![1];
        const splitLine = topBlocks[k].map![0];
        if (splitLine <= prevEndLine) continue;
        const splitCharInTail = lineStarts[splitLine] ?? -1;
        if (splitCharInTail < minAdvance || tail.length - splitCharInTail < 200) continue;
        const remainingTail = tail.slice(splitCharInTail);
        if (!remainingTail.includes("\n") || UNSAFE_BOUNDARY_RE.test(remainingTail)) continue;
        if (!isFenceBalanced(tail.slice(0, splitCharInTail))) continue;
        for (let i = 0; i < k; i += 1) {
          const frozenEl = current.children[frozenCount + i];
          if (frozenEl) collectHeadings(frozenEl, frozenHeadings);
        }
        frozenOffset += splitCharInTail;
        frozenCount += k;
        break;
      }
    }
  }

  streamStates.set(container, { lastText: text, frozenOffset, frozenCount, frozenHeadings });
}
