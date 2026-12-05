import { privateField } from "./domTargets";

export type Editable = HTMLInputElement | HTMLTextAreaElement | HTMLElement;
export interface EditSnapshot { element: Editable; original: string; start: number; end: number }
export interface EditUndo { element: Editable; before: string; after: string }
export function editableElement(element: HTMLElement): Editable {
  const target = element.closest<HTMLElement>('input,textarea,[contenteditable="true"],[contenteditable="plaintext-only"]');
  if (!target || privateField(target)) throw new Error("请选择普通文本输入框，密码、验证码和文件字段不可用。");
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    if (target.disabled || target.readOnly || (target instanceof HTMLInputElement && !["text", "search", "url", "email", "tel"].includes(target.type))) {
      throw new Error("该字段不可编辑或不是文本字段。");
    }
  } else if (target.children.length || target.getAttribute("aria-readonly") === "true") {
    throw new Error("此富文本编辑器需要专门适配；请使用普通文本框，避免破坏排版。");
  }
  return target;
}
export function editableValue(element: Editable): string {
  return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement ? element.value : element.textContent || "";
}
export function captureEdit(element: HTMLElement): EditSnapshot {
  const target = editableElement(element), original = editableValue(target);
  if (!original.trim()) throw new Error("输入框为空，请先填写内容。");
  if (original.length > 12000) throw new Error("单次支持 12000 字以内，请缩小输入内容。");
  let start = 0, end = original.length;
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    if (target.selectionStart !== null && target.selectionEnd !== null && target.selectionEnd > target.selectionStart) {
      start = target.selectionStart; end = target.selectionEnd;
    }
  } else {
    const selection = window.getSelection();
    if (selection?.rangeCount && !selection.isCollapsed && target.contains(selection.anchorNode) && target.contains(selection.focusNode)) {
      const range = selection.getRangeAt(0), prefix = range.cloneRange();
      prefix.selectNodeContents(target); prefix.setEnd(range.startContainer, range.startOffset);
      start = prefix.toString().length; end = start + range.toString().length;
    }
  }
  return { element: target, original, start, end };
}
export function assertEditCurrent(snapshot: EditSnapshot): void {
  if (!snapshot.element.isConnected || editableElement(snapshot.element) !== snapshot.element || editableValue(snapshot.element) !== snapshot.original) {
    throw new Error("原字段已变化，请重新选取后再改写；本次没有回填。");
  }
}
export function setEditableValue(element: Editable, value: string): void {
  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    if (element.maxLength >= 0 && value.length > element.maxLength) throw new Error("改写结果超过字段字数限制。");
    const prototype = element instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(element, value);
  } else { element.textContent = value; }
  element.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  element.dispatchEvent(new Event("change", { bubbles: true }));
}
export function applyEdit(snapshot: EditSnapshot, replacement: string): EditUndo {
  assertEditCurrent(snapshot);
  const after = snapshot.original.slice(0, snapshot.start) + replacement + snapshot.original.slice(snapshot.end);
  if (after === snapshot.original) throw new Error("建议与原文一致，无需回填。");
  setEditableValue(snapshot.element, after);
  if (editableValue(snapshot.element) !== after) throw new Error("页面未接受改写结果，请核对字段；未记录可撤回操作。");
  return { element: snapshot.element, before: snapshot.original, after };
}
export function undoEdit(undo: EditUndo): void {
  if (!undo.element.isConnected || editableElement(undo.element) !== undo.element || editableValue(undo.element) !== undo.after) {
    throw new Error("字段已有后续修改，不能自动撤回；请手动核对。");
  }
  setEditableValue(undo.element, undo.before);
}

export interface TextChange { before: string; after: string; changed: boolean; accepted: boolean }
// Bounded character diff. Long passages fall back to one editable middle section.
export function textChanges(before: string, after: string): TextChange[] {
  let prefix = 0, suffix = 0;
  while (prefix < Math.min(before.length, after.length) && before[prefix] === after[prefix]) prefix++;
  while (suffix < Math.min(before.length, after.length) - prefix && before[before.length - suffix - 1] === after[after.length - suffix - 1]) suffix++;
  const a = Array.from(before.slice(prefix, before.length - suffix)), b = Array.from(after.slice(prefix, after.length - suffix));
  const pieces: TextChange[] = [];
  const add = (old: string, next: string, changed: boolean) => {
    const last = pieces.at(-1);
    if (last?.changed === changed) { last.before += old; last.after += next; }
    else pieces.push({ before: old, after: next, changed, accepted: true });
  };
  if (prefix) add(before.slice(0, prefix), after.slice(0, prefix), false);
  if (a.length * b.length > 250000) add(a.join(""), b.join(""), true);
  else {
    const lengths = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
      lengths[i][j] = a[i] === b[j] ? 1 + lengths[i + 1][j + 1] : Math.max(lengths[i + 1][j], lengths[i][j + 1]);
    }
    let i = 0, j = 0;
    while (i < a.length || j < b.length) {
      if (i < a.length && j < b.length && a[i] === b[j]) { add(a[i++], b[j++], false); }
      else if (j < b.length && (i === a.length || lengths[i][j + 1] >= lengths[i + 1][j])) add("", b[j++], true);
      else add(a[i++], "", true);
    }
  }
  if (suffix) add(before.slice(before.length - suffix), after.slice(after.length - suffix), false);
  return pieces;
}
export const acceptedText = (changes: TextChange[]): string => changes.map(part => part.changed && !part.accepted ? part.before : part.after).join("");
