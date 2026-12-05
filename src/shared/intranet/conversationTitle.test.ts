import { describe, expect, it } from "vitest";
import { deriveIntranetTitle, extractDocNumber } from "./conversationTitle";

describe("内网对话标题派生", () => {
  it("从文本识别业务单号", () => {
    expect(extractDocNumber("请审阅 PO-2026-031 采购申请")).toBe("PO-2026-031");
    expect(extractDocNumber("没有单号的一段说明")).toBeNull();
  });

  it("标题包含动作与业务单号", () => {
    const title = deriveIntranetTitle({ action: "summarize", text: "REQ-20261103 审批意见与风险点" });
    expect(title).toContain("总结");
    expect(title).toContain("REQ-20261103");
  });

  it("过长文本被截断且不超过长度上限", () => {
    const title = deriveIntranetTitle({ action: "explain", text: "流程".repeat(100) });
    expect(title.length).toBeLessThanOrEqual(60);
  });

  it("空文本返回未命名", () => {
    expect(deriveIntranetTitle({ action: "custom", text: "  " })).toBe("对话 · 未命名");
  });
});
