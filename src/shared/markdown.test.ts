// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { renderMarkdown, updateMarkdown } from "./markdown";
import sample from "../../docs/markdown-preview.md?raw";

describe("shared Markdown rendering", () => {
  it("流式追加文字时保留已有段落、选区所在文本节点", () => {
    const box = document.createElement("div");
    updateMarkdown(box, "第一段\n\n第二");
    const paragraph = box.querySelector("p");
    const tail = box.querySelector("p:last-child")!.firstChild;
    updateMarkdown(box, "第一段\n\n第二段。");
    expect(box.querySelector("p")).toBe(paragraph);
    expect(box.querySelector("p:last-child")!.firstChild).toBe(tail);
    expect(tail?.textContent).toBe("第二段。");
  });

  it("keeps untrusted HTML inert and accepts only http links", () => {
    const result = renderMarkdown('<script>alert(1)</script> [bad](javascript:alert) [good](https://example.com)');
    expect(result.querySelector("script")).toBeNull();
    expect(result.textContent).toContain("<script>alert(1)</script>");
    expect(result.querySelectorAll("a")).toHaveLength(1);
    expect(result.querySelector("a")?.rel).toBe("noopener noreferrer");
  });
  it("preserves code and table rendering after sharing the page renderer", () => {
    const result = renderMarkdown('```js\nconst x = "<b>";\n```\n\n| A | B |\n|---|---:|\n| x | 2 |');
    expect(result.querySelector("pre code")?.textContent).toBe('const x = "<b>";');
    expect(result.querySelector("[data-code-copy]")?.textContent).toBe("复制");
    expect(result.querySelector("tbody td:last-child")?.textContent).toBe("2");
  });
});

describe("对话 Markdown 格式样例", () => {
  it("粗体内的提交号保留代码格式，源码引用只展示标签", () => {
    const root = renderMarkdown(sample);
    expect(Array.from(root.querySelectorAll("p > strong:first-child code")).map(e => e.textContent)).toEqual(expect.arrayContaining(["7b60f243", "9bf4716c"]));
    expect(root.textContent).not.toContain("[client.ts:112]");
    expect(root.textContent).not.toContain("[查看实现][queue]");
    expect(root.textContent).not.toContain("01_源码/runtime/");
  });
  it("支持多级列表、嵌套引用、任务列表、转义表格和两类代码块", () => {
    const root = renderMarkdown(sample);
    expect(root.querySelector("ul > li > ol > li")?.textContent).toContain("读取队列");
    expect(root.querySelector("blockquote blockquote")?.textContent).toContain("配置生效");
    expect(Array.from(root.querySelectorAll<HTMLInputElement>("input[type=checkbox]")).map(input => [input.checked, input.disabled])).toEqual([[true,true],[false,true]]);
    expect(root.querySelector("tbody tr td:nth-child(2) code")?.textContent).toBe("a|b");
    expect(root.querySelector("tbody tr")?.children.length).toBe(3);
    expect(root.querySelectorAll("pre code")).toHaveLength(2);
    expect(root.querySelector("hr")).toBeTruthy();
    expect(root.querySelector("s,del")?.textContent).toBe("删除线");
    expect(root.querySelector("strong em")?.textContent).toBe("斜体");
    expect(root.querySelector("h6")?.textContent).toBe("六级标题");
  });
});

it("识别带空格、中文、行号以及标题的文件引用；不会跳转到宿主页面", () => {
  const root = renderMarkdown('[client.ts:112](<01_源码/runtime files/client.ts#L112>)');
  const ref = root.querySelector<HTMLElement>(".yunai-md-reference");
  expect(ref?.textContent).toBe("client.ts:112");
  expect(ref?.title).toBe("01_源码/runtime files/client.ts#L112");
  ref!.click();
  expect(ref?.textContent).toBe("01_源码/runtime files/client.ts#L112");
  ref!.click();
  expect(ref?.textContent).toBe("client.ts:112");
  expect(root.querySelector("a[href]")).toBeNull();
});

it("流式跨分片闭合围栏、代码与引用定义后，得到和一次性渲染相同的正文", () => {
  const box = document.createElement("div");
  for (let i = 1; i < sample.length; i += 37) updateMarkdown(box, sample.slice(0,i));
  updateMarkdown(box, sample);
  const actual = box.querySelector(".yunai-md")!;
  // 比较块内 DOM；块之间的换行对排版无影响。
  expect([...actual.children].map(el => el.outerHTML)).toEqual([...renderMarkdown(sample).children].map(el => el.outerHTML));
});

it("图片需主动加载，原文 HTML 与不安全协议均不执行", () => {
  const root = renderMarkdown('![图](https://example.com/demo.png) [危险](javascript:alert(1)) <img src=x onerror=alert(1)>');
  expect(root.querySelector("img, [onerror], a[href^=javascript]")).toBeNull();
  root.querySelector<HTMLButtonElement>("button.yunai-md-image")!.click();
  expect(root.querySelector("img")?.getAttribute("src")).toBe("https://example.com/demo.png");
});

it("保留有序列表起始号和硬换行，转义的任务标记与代码不生成复选框", () => {
  const root = renderMarkdown('7. 第七项\n8. 第八项\n\n- \\[x] 原样\n- `[x]` 代码\n\n第一行  \n第二行');
  expect(root.querySelector("ol")?.start).toBe(7);
  expect(root.querySelector("br")).toBeTruthy();
  expect(root.querySelector("input")).toBeNull();
});

it("超长文档流式分块增量更新时保留前置块与代码块滚动位置，且结果与整篇渲染一致", () => {
  const prefix = Array.from({ length: 14 }, (_, i) => `第 ${i + 1} 段：${"这是用于验证前置块冻结与增量更新的长段落内容。".repeat(4)}`).join("\n\n");
  const full = `${prefix}\n\n\`\`\`ts\nconst a = 1;\nconst b = 2;\n\`\`\`\n\n| 列一 | 列二 |\n| --- | --- |\n| 甲 | 乙 |\n\n收尾段落。`;
  const box = document.createElement("div");
  updateMarkdown(box, prefix + "\n\n```ts\nconst a = 1;\n");
  const firstParagraph = box.querySelector(".yunai-md > p");
  const pre = box.querySelector<HTMLElement>(".yunai-code-block pre")!;
  pre.scrollLeft = 42;
  updateMarkdown(box, prefix + "\n\n```ts\nconst a = 1;\nconst b = 2;\n");
  expect(box.querySelector(".yunai-md > p")).toBe(firstParagraph);
  expect(box.querySelector<HTMLElement>(".yunai-code-block pre")).toBe(pre);
  expect(pre.scrollLeft).toBe(42);
  updateMarkdown(box, full);
  expect(box.querySelector(".yunai-md > p")).toBe(firstParagraph);
  const actual = box.querySelector(".yunai-md")!;
  expect([...actual.children].map((el) => el.outerHTML)).toEqual([...renderMarkdown(full).children].map((el) => el.outerHTML));
});

it("含多级 ATX 标题、重复标题锚点、水平线与增长列表的超长流式文档能够冻结前置块且与整篇渲染完全一致", () => {
  const sections = Array.from({ length: 6 }, (_, i) => [
    `## 核心结论`,
    `### 第 ${i + 1} 节详情`,
    `这里是一段较长的分析说明，用于跨过流式冻结阈值并检验标题锚点去重：${"验证单次 token.map 冻结与标题去重一致性。".repeat(6)}`,
    `---`
  ].join("\n\n")).join("\n\n");
  const listStep1 = `${sections}\n\n- 列表第一项\n- 列表第二项`;
  const listStep2 = `${listStep1}（追加说明）\n- 列表第三项\n\n## 核心结论\n\n收尾总结段落。`;

  const box = document.createElement("div");
  updateMarkdown(box, listStep1);
  const firstHeading = box.querySelector(".yunai-md > h2")!;
  const secondDupHeading = box.querySelectorAll(".yunai-md > h2")[1]!;
  const ul = box.querySelector(".yunai-md > ul")!;
  const firstLi = ul.children[0];
  const secondLiText = ul.children[1].firstChild;

  expect(firstHeading.getAttribute("data-md-heading")).toBe("核心结论");
  expect(secondDupHeading.getAttribute("data-md-heading")).toBe("核心结论-1");

  updateMarkdown(box, listStep2);
  expect(box.querySelector(".yunai-md > h2")).toBe(firstHeading);
  expect(box.querySelectorAll(".yunai-md > h2")[1]).toBe(secondDupHeading);
  expect(box.querySelector(".yunai-md > ul")).toBe(ul);
  expect(ul.children[0]).toBe(firstLi);
  expect(ul.children[1].firstChild).toBe(secondLiText);
  expect(secondLiText?.textContent).toBe("列表第二项（追加说明）");

  const actual = box.querySelector(".yunai-md")!;
  const expected = renderMarkdown(listStep2);
  expect([...actual.children].map((el) => el.outerHTML)).toEqual([...expected.children].map((el) => el.outerHTML));
});

it("流式冻结后尾部迟到引用链接定义会自动解冻并回填前置引用", () => {
  const intro = `前置引用链接 [官方文档][doc] 的说明段落。${"补充长正文以触发前置块冻结。".repeat(45)}`;
  const middle = Array.from({ length: 6 }, (_, i) => `## 章节 ${i + 1}\n\n${"章节正文内容。".repeat(25)}`).join("\n\n");
  const beforeRef = `${intro}\n\n${middle}\n\n尾部正文正在输入。`;
  const withRef = `${beforeRef}\n\n[doc]: https://spec.commonmark.org/`;

  const box = document.createElement("div");
  updateMarkdown(box, beforeRef);
  expect(box.querySelector("a[href='https://spec.commonmark.org/']")).toBeNull();

  updateMarkdown(box, withRef);
  const link = box.querySelector<HTMLAnchorElement>("a[href='https://spec.commonmark.org/']");
  expect(link?.textContent).toBe("官方文档");
  const actual = box.querySelector(".yunai-md")!;
  expect([...actual.children].map((el) => el.outerHTML)).toEqual([...renderMarkdown(withRef).children].map((el) => el.outerHTML));
});
