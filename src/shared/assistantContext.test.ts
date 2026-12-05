import { describe, expect, it } from "vitest";
import { buildAssistantFileContext, describeAssistantContext, includedContextCharacters, resolveAssistantSourcePresentation } from "./assistantContext";

const files = [
  { id: "one", name: "操作步骤.pdf", extension: ".pdf", content: "第一份正文" },
  { id: "two", name: "交付说明.docx", extension: ".docx", content: "第二份正文" }
];

describe("assistant file context", () => {
  it("keeps page attribution and reports each material's actual outgoing range", () => {
    const sources = [{ id: "page", name: "制度", sourceUrl: "https://docs.example/policy", content: "页面内容" }, ...files];
    const complete = buildAssistantFileContext(sources, Infinity);
    expect(complete).toContain("[网页：制度]\n来源：https://docs.example/policy\n页面内容");
    const cutoff = complete.indexOf("第一份正文") + 3;
    expect(includedContextCharacters(sources, "page", cutoff)).toBe(4);
    expect(includedContextCharacters(sources, "one", cutoff)).toBe(3);
    expect(includedContextCharacters(sources, "two", cutoff)).toBe(0);
    expect(includedContextCharacters(sources, "unknown", cutoff)).toBe(0);
    expect(buildAssistantFileContext(sources, cutoff).endsWith("第一份")).toBe(true);
  });
  it("shows the exact file truncation used by the outgoing context without changing the sources", () => {
    const summary = describeAssistantContext("", files, 15);
    expect(buildAssistantFileContext(files, 15)).toHaveLength(15);
    expect(summary).toContain("前 15 字");
    expect(summary).toContain("超出部分未发送");
    expect(files[1].content).toBe("第二份正文");
    expect(describeAssistantContext("正文")).toContain("2 字");
  });
  it("combines multiple file bodies for the model", () => {
    expect(buildAssistantFileContext(files)).toContain("[文件：操作步骤.pdf]\n第一份正文");
    expect(buildAssistantFileContext(files)).toContain("[文件：交付说明.docx]\n第二份正文");
  });

  it("shows only filename tags for file sources", () => {
    expect(resolveAssistantSourcePresentation("不应展示的文件正文", files)).toEqual({
      kind: "files",
      names: ["操作步骤.pdf", "交付说明.docx"]
    });
  });

  it("keeps the complete source for plain text", () => {
    const text = "本地来源全文\n第二段";
    expect(resolveAssistantSourcePresentation(text, undefined)).toEqual({ kind: "text", text });
  });
});
