import { elementLabel, privateField, resolveTarget, visible } from "./domTargets";
import { fieldText } from "./fieldTransfer";
import type { PageTarget } from "./pageTools";
type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
export interface TransferRow { label: string; target: PageTarget; value: string; expected: string }
interface PreparedField { element: Control; label: string; before: string; after: string }
export interface PreparedTransfer { fields: PreparedField[] }
function isControl(element: HTMLElement): element is Control {
  return element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement || element instanceof HTMLSelectElement;
}
function control(element: HTMLElement): Control {
  if (!isControl(element) || privateField(element) || element.disabled || !visible(element) ||
      ((element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) && element.readOnly) ||
      (element instanceof HTMLSelectElement && element.multiple) ||
      (element instanceof HTMLInputElement && !["text","search","email","url","tel","checkbox"].includes(element.type))) {
    throw new Error("请选择可编辑的文本框、单选下拉框或复选框；该控件不可回填。");
  }
  return element;
}
export function readField(element: HTMLElement, destination = false): { label: string; value: string } {
  if (!visible(element) || privateField(element) || element.querySelector('input[type="password"],input[autocomplete="one-time-code"]')) throw new Error("字段不可读取，请选择可见的单个非敏感字段。");
  if (destination) control(element);
  const value = element instanceof HTMLInputElement && element.type === "checkbox" ? String(element.checked) :
    isControl(element) ? element.value : element.innerText || element.textContent || "";
  return {label:isControl(element) ? elementLabel(element) || element.getAttribute("name") || "未命名字段" : element.getAttribute("aria-label") || "页面文字",value:destination ? value : fieldText(value.trim())};
}
function currentValue(element: Control): string {
  return element instanceof HTMLInputElement && element.type === "checkbox" ? String(element.checked) : element.value;
}
function normalizedValue(element: Control, source: string, restoring = false): string {
  if (element instanceof HTMLSelectElement) {
    const options = [...element.options].filter(o=>restoring || (!o.disabled && !(o.parentElement instanceof HTMLOptGroupElement && o.parentElement.disabled)));
    // A captured old value may be a disabled placeholder; restore by value, not display label.
    const matches = options.filter(o=>o.value === source || (!restoring && o.label.trim() === source.trim()));
    if (restoring && source === "" && !matches.length) return ""; // Restore selectedIndex === -1.
    if (matches.length !== 1) throw new Error("下拉框中没有唯一匹配的选项，请调整来源值。");
    return matches[0].value;
  }
  if (element instanceof HTMLInputElement && element.type === "checkbox") {
    if (["true","是","1","勾选"].includes(source.trim().toLowerCase())) return "true";
    if (["false","否","0","不勾选"].includes(source.trim().toLowerCase())) return "false";
    throw new Error("复选框来源值需为 是/否 或 true/false。");
  }
  if (element.maxLength >= 0 && source.length > element.maxLength) throw new Error("来源值超出目标字段字数限制。");
  return source;
}
function writeValue(element: Control, value: string): void {
  if (element instanceof HTMLInputElement && element.type === "checkbox") Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"checked")!.set!.call(element,value === "true");
  else {
    const prototype = element instanceof HTMLInputElement ? HTMLInputElement.prototype : element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLSelectElement.prototype;
    Object.getOwnPropertyDescriptor(prototype,"value")!.set!.call(element,value);
  }
  element.dispatchEvent(new Event("input",{bubbles:true,composed:true})); element.dispatchEvent(new Event("change",{bubbles:true}));
}
export function prepareTransfer(rows: TransferRow[]): PreparedTransfer {
  if (!rows.length || rows.length > 20) throw new Error("一次回填支持 1—20 个字段。");
  const fields = rows.map(row=>{
    fieldText(row.value);
    const element = control(resolveTarget(row.target, true));
    if (currentValue(element) !== row.expected) throw new Error("目标字段已经变化，请重新选择并预览。");
    return {element,label:row.label,before:currentValue(element),after:normalizedValue(element,row.value)};
  });
  if (new Set(fields.map(f=>f.element)).size !== fields.length) throw new Error("目标字段重复。");
  return {fields};
}
function assertField(field: PreparedField, expected: string, restoring = false): void {
  if (!field.element.isConnected || control(field.element) !== field.element || currentValue(field.element) !== expected || normalizedValue(field.element,field.after,restoring) !== field.after) throw new Error("目标字段已经变化，回填已停止。");
}
function writeTransfer(plan: PreparedTransfer, restoring = false): void {
  plan.fields.forEach(field=>assertField(field,field.before,restoring));
  const written: PreparedField[] = [];
  try {
    for (const field of plan.fields) {
      assertField(field,field.before,restoring);
      if (field.before === field.after) continue;
      written.push(field); writeValue(field.element,field.after);
      if (!field.element.isConnected || currentValue(field.element) !== field.after) throw new Error("页面未接受字段值，请检查表单。");
    }
  } catch (error) {
    let restored = 0;
    for (const field of written.reverse()) {
      if (field.element.isConnected && currentValue(field.element) === field.after) { writeValue(field.element,field.before); if(currentValue(field.element) === field.before) restored++; }
    }
    throw new Error(String((error as Error).message) + (restored === written.length ? " 已恢复本次已写入字段。" : " 部分字段无法恢复，请逐项核对表单。"));
  }
}
export function applyTransfer(plan: PreparedTransfer): void {
  writeTransfer(plan);
}
export function undoTransfer(plan: PreparedTransfer): void {
  plan.fields.forEach(field=>assertField(field,field.after));
  // Reuse the same preflight and rollback path in reverse, preserving later user input.
  writeTransfer({fields:plan.fields.map(field=>({...field,before:field.after,after:field.before}))},true);
}
export function transferSummary(plan: PreparedTransfer): Array<{label:string;before:string;after:string}> {
  return plan.fields.map(field=>({label:field.label,before:field.before,after:field.after}));
}
