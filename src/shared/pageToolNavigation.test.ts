import { describe, expect, it } from "vitest";
import { INTRANET_TOOL_ID, PAGE_TOOL_ENTRIES, pageToolBadge, pageToolFromSearch } from "./pageToolNavigation";

describe("网页工具入口", () => {
  it("包含五项网页工具与内网增强板块", () => {
    expect(PAGE_TOOL_ENTRIES.map((entry) => entry.id)).toEqual(["monitor", "help", "incident", "inline", "transfer", "intranet"]);
    expect(INTRANET_TOOL_ID).toBe("intranet");
  });

  it("能力增强入口带 19 项能力标识，其他入口不带", () => {
    expect(pageToolBadge("intranet")).toBe("19 项");
    expect(pageToolBadge("monitor")).toBe("");
  });

  it("从查询参数解析工具，未知工具回退到状态关注", () => {
    expect(pageToolFromSearch("?tool=intranet")).toBe("intranet");
    expect(pageToolFromSearch("?tool=help")).toBe("help");
    expect(pageToolFromSearch("?tool=unknown")).toBe("monitor");
    expect(pageToolFromSearch("")).toBe("monitor");
  });
});
