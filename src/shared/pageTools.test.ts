// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { executeReplayStep, readTarget, resolveTarget } from "./domTargets";
import { observedChange, validateMonitor, type MonitorDraft, type PageTarget } from "./pageTools";
const target: PageTarget = { selector: "#state", tag: "DIV", text: "处理中", label: "处理中", frameUrl: "https://oa.test/" };
afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks(); });
function visibleDom(html: string) {
  document.body.innerHTML = html;
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
}
describe("monitor correctness", () => {
  it("requires explicit identity for replay and rejects an empty target", () => {
    const draft: MonitorDraft = { tabId: 1, entryUrl: "https://oa.test/", mode: "replay", steps: [], target, baseline: "处理中", recording: false };
    expect(() => validateMonitor(draft, "流程", "", 5)).toThrow("流程编号");
    expect(() => validateMonitor(draft, "流程", "OA-42", 5)).not.toThrow();
    expect(() => validateMonitor({ ...draft, baseline: "" }, "流程", "OA-42", 5)).toThrow("文字");
  });
  it("never treats empty/loading loss as a change and normalizes whitespace", () => {
    expect(observedChange("处理中", "")).toBe(false);
    expect(observedChange("待 审批", " 待\n审批 ")).toBe(false);
    expect(observedChange("待审批", "已通过")).toBe(true);
  });
  it("refuses ambiguous targets, wrong record and expired login", () => {
    visibleDom('<div id="state">已完成</div><div id="state">处理中</div>');
    expect(() => resolveTarget(target)).toThrow("不唯一");
    visibleDom('<div id="state">已完成</div><p>OA-43</p>');
    expect(() => readTarget(target, "OA-42")).toThrow("标识");
    visibleDom('<div id="state">已完成</div><input type="password"/>');
    expect(() => readTarget(target)).toThrow("登录");
  });
  it("does not replay submit, credential or changed-label actions", () => {
    visibleDom('<form><button id="submit">提交</button></form><button id="changed">删除</button><input id="password" type="password"/>');
    const click = vi.spyOn(HTMLElement.prototype, "click");
    expect(() => executeReplayStep({ kind: "click", target: { ...target, selector: "#submit", tag: "BUTTON", label: "提交" } })).toThrow("业务");
    expect(() => executeReplayStep({ kind: "input", value: "secret", target: { ...target, selector: "#password", tag: "INPUT", label: "" } })).toThrow("密码");
    expect(() => executeReplayStep({ kind: "click", target: { ...target, selector: "#changed", tag: "BUTTON", label: "查看" } })).toThrow("变化");
    expect(click).not.toHaveBeenCalled();
  });
  it("replays query input with native events and reads updated state", () => {
    visibleDom('<input id="query" aria-label="搜索"/><div id="state">已完成 OA-42</div>');
    const input = document.querySelector("input")!;
    const listener = vi.fn(); input.addEventListener("input", listener);
    executeReplayStep({ kind: "input", value: "OA-42", target: { ...target, selector: "#query", tag: "INPUT", label: "搜索" } });
    expect(input.value).toBe("OA-42"); expect(listener).toHaveBeenCalledOnce();
    expect(readTarget(target, "OA-42")).toBe("已完成 OA-42");
  });
});
