// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { acceptedText, applyEdit, captureEdit, textChanges, undoEdit } from "./editable";
describe("guarded inline editing", () => {
  beforeEach(() => { document.body.innerHTML = '<textarea id="editor">前文。原始说明。后文。</textarea>'; });
  it("replaces only the captured selection and emits native input events", () => {
    const field = document.querySelector("textarea")!; field.setSelectionRange(3, 7);
    const values: string[] = []; field.addEventListener("input", () => values.push(field.value));
    const undo = applyEdit(captureEdit(field), "清晰说明");
    expect(field.value).toBe("前文。清晰说明。后文。"); expect(values).toEqual([field.value]); undoEdit(undo); expect(field.value).toBe("前文。原始说明。后文。");
  });
  it("blocks stale snapshots, replaced DOM nodes and undo after subsequent user edits", () => {
    const field = document.querySelector("textarea")!, snapshot = captureEdit(field); field.value = "用户新输入";
    expect(() => applyEdit(snapshot,"建议")).toThrow("已变化");
    const undo = applyEdit(captureEdit(field), "建议"); field.value += "后续修改"; expect(() => undoEdit(undo)).toThrow("后续修改");
    const next = captureEdit(field); field.remove(); expect(() => applyEdit(next,"无效")).toThrow("已变化");
  });
  it("rejects private, readonly and rich editors, respects maxlength", () => {
    document.body.innerHTML = '<input type="password"><input readonly value="原文"><div contenteditable="true"><strong>排版</strong></div><input id="short" maxlength="3" value="原文">';
    for (const element of document.querySelectorAll<HTMLElement>('input:not(#short),div')) expect(() => captureEdit(element)).toThrow();
    expect(() => applyEdit(captureEdit(document.querySelector("#short")!),"超长文字")).toThrow("字数");
  });
  it("supports plain contenteditable without interpreting AI output as HTML", () => {
    document.body.innerHTML = '<div contenteditable="true">说明</div>'; const field = document.querySelector("div")!;
    const undo = applyEdit(captureEdit(field), '<img src=x onerror=alert(1)>'); expect(field.children.length).toBe(0); undoEdit(undo); expect(field.textContent).toBe("说明");
  });
  it("allows accepting individual changes, with a bounded long-text fallback", () => {
    const changes = textChanges("需要优化工单并改善体验。", "建议优化工单并提升体验。"); expect(acceptedText(changes)).toBe("建议优化工单并提升体验。");
    changes.filter(c=>c.changed).forEach(c=>c.accepted=false); expect(acceptedText(changes)).toBe("需要优化工单并改善体验。");
    const long = textChanges("a".repeat(2000),"b".repeat(2000)); expect(long.length).toBe(1); expect(acceptedText(long)).toBe("b".repeat(2000));
  });
});
