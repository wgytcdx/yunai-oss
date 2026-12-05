import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { JSDOM } from "jsdom";

async function page(html, prompts = []) {
  const dom = new JSDOM(html, { url: "https://intranet.example.test/work/item", runScripts: "outside-only" });
  const downloads = [];
  let blobParts = [];
  dom.window.prompt = () => prompts.shift() ?? "";
  dom.window.Blob = class {
    constructor(parts) { blobParts = parts; }
  };
  dom.window.URL.createObjectURL = () => "blob:local-test";
  dom.window.URL.revokeObjectURL = () => undefined;
  dom.window.HTMLAnchorElement.prototype.click = function () { downloads.push(this.download); };
  return {
    dom,
    downloads,
    downloadedText: () => blobParts.join(""),
    async run(id) {
      const source = await readFile(new URL(`./${id}/browser.js`, import.meta.url), "utf8");
      return dom.window.eval(source);
    }
  };
}

describe("intranet browser skills", () => {
  it("exports the current document as Markdown", async () => {
    const fixture = await page("<main><h1>交付说明</h1><p>上线步骤</p><ul><li>验证环境</li></ul></main>");
    const result = await fixture.run("export-page-markdown");
    expect(result.ok).toBe(true);
    expect(fixture.downloads).toEqual(["页面资料.md"]);
    expect(fixture.downloadedText()).toContain("# 交付说明\n\n上线步骤");
    fixture.dom.window.close();
  });

  it("creates a clickable page outline", async () => {
    const fixture = await page("<main><h1>项目</h1><h2>部署</h2></main>");
    let scrolled = false;
    let outlineShadow;
    const attachShadow = fixture.dom.window.HTMLElement.prototype.attachShadow;
    fixture.dom.window.HTMLElement.prototype.attachShadow = function (options) {
      outlineShadow = attachShadow.call(this, options);
      return outlineShadow;
    };
    fixture.dom.window.HTMLElement.prototype.scrollIntoView = () => { scrolled = true; };
    expect((await fixture.run("page-outline")).ok).toBe(true);
    const host = fixture.dom.window.document.querySelector("[data-yunai-page-outline]");
    expect(host).not.toBeNull();
    expect(outlineShadow.querySelectorAll("section > button")).toHaveLength(2);
    outlineShadow.querySelector("section > button").click();
    expect(scrolled).toBe(true);
    fixture.dom.window.close();
  });

  it("exports only unique same-origin links", async () => {
    const fixture = await page('<a href="/docs#top">文档</a><a href="/docs#next">重复</a><a href="https://elsewhere.test/x">外站</a>');
    expect((await fixture.run("same-origin-links")).message).toContain("1 条");
    expect(fixture.downloadedText()).toBe("文档\thttps://intranet.example.test/docs");
    fixture.dom.window.close();
  });

  it("highlights and clears a keyword without changing text nodes", async () => {
    const fixture = await page("<main><p>风险分析与风险处置</p></main>", ["风险", ""]);
    const highlights = new Map();
    fixture.dom.window.CSS = { highlights };
    fixture.dom.window.Highlight = class { constructor(...ranges) { this.ranges = ranges; } };
    expect((await fixture.run("highlight-keyword")).message).toContain("2 处");
    expect(highlights.get("yunai-keyword").ranges).toHaveLength(2);
    expect(fixture.dom.window.document.querySelector("p").textContent).toBe("风险分析与风险处置");
    expect((await fixture.run("highlight-keyword")).ok).toBe(true);
    expect(highlights.has("yunai-keyword")).toBe(false);
    fixture.dom.window.close();
  });

  it("exports CSV with quoted cells and neutralizes formulas", async () => {
    const fixture = await page("<table><tr><th>名称</th><th>金额</th></tr><tr><td>=cmd</td><td>1,200</td></tr></table>");
    expect((await fixture.run("export-table-csv")).ok).toBe(true);
    expect(fixture.downloads).toEqual(["表格-1.csv"]);
    expect(fixture.downloadedText()).toContain('"\'=cmd","1,200"');
    fixture.dom.window.close();
  });

  it("calculates numeric table statistics", async () => {
    const fixture = await page("<table><tr><th>名称</th><th>数量</th></tr><tr><td>甲</td><td>1,200</td></tr><tr><td>乙</td><td>300</td></tr></table>", ["2"]);
    const result = await fixture.run("table-statistics");
    expect(result).toMatchObject({ ok: true });
    expect(result.message).toContain("合计 1,500");
    expect(result.message).toContain("平均 750");
    fixture.dom.window.close();
  });

  it("filters table rows and restores them", async () => {
    const fixture = await page("<table><tr><th>名称</th></tr><tr><td>甲项目</td></tr><tr><td>乙项目</td></tr></table>", ["甲", ""]);
    const rows = fixture.dom.window.document.querySelectorAll("tr");
    expect((await fixture.run("table-filter")).message).toContain("匹配 1 行");
    expect(rows[2].hidden).toBe(true);
    expect((await fixture.run("table-filter")).ok).toBe(true);
    expect(rows[2].hidden).toBe(false);
    fixture.dom.window.close();
  });

  it("lists field metadata without exposing entered values", async () => {
    const fixture = await page('<label>需求标题<input name="title" required value="机密内容"></label><input type="password" value="secret">');
    const result = await fixture.run("form-field-inventory");
    expect(result.message).toContain("需求标题");
    expect(result.message).toContain("必填");
    expect(result.message).not.toContain("机密内容");
    expect(result.message).not.toContain("secret");
    fixture.dom.window.close();
  });

  it("saves and restores a form draft without password fields", async () => {
    const fixture = await page('<input name="title" value="草稿标题"><input name="approved" type="checkbox" checked><select name="state"><option value="open" selected>开放</option><option value="closed">关闭</option></select><input name="password" type="password" value="secret">');
    const fields = fixture.dom.window.document.querySelectorAll("input,select");
    let changes = 0;
    fields[0].addEventListener("change", () => { changes += 1; });
    expect((await fixture.run("save-form-draft")).message).toContain("3 个字段");
    expect(fixture.dom.window.localStorage.getItem("yunai:form-draft:/work/item")).not.toContain("secret");
    fields[0].value = "已修改";
    fields[1].checked = false;
    fields[2].value = "closed";
    fields[3].value = "new-secret";
    expect((await fixture.run("restore-form-draft")).message).toContain("3/3");
    expect(fields[0].value).toBe("草稿标题");
    expect(fields[1].checked).toBe(true);
    expect(fields[2].value).toBe("open");
    expect(fields[3].value).toBe("new-secret");
    expect(changes).toBe(1);
    fixture.dom.window.close();
  });


  it("slugifies the page title into a safe filename with domain", async () => {
    const fixture = await page("<main><h1>季度报告</h1></main>");
    fixture.dom.window.document.title = "Q3 财务/数据 汇总!!!";
    const result = await fixture.run("slugify-export-title");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("q3-财务数据-汇总");
    expect(result.message).toContain("intranet-example-test");
    fixture.dom.window.close();
  });

  it("converts the current selection to Markdown with a character count", async () => {
    const fixture = await page("<main><p>正文</p></main>");
    fixture.dom.window.getSelection = () => ({ toString: () => "第一段\n\n第二段\n- 列表项" });
    const result = await fixture.run("copy-selection-markdown");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("字符");
    fixture.dom.window.close();
  });

  it("audits image alt text and reports counts", async () => {
    const fixture = await page('<main><img src="a.png"><img src="b.png" alt=""><img src="logo.png" alt="logo"><img src="c.png" alt="公司大楼"></main>');
    const result = await fixture.run("image-alt-audit");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("共 4 张图片");
    expect(result.message).toContain("缺失 alt 1 张");
    expect(result.message).toContain("空 alt 1 张");
    expect(result.message).toContain("alt 与文件名相同 1 张");
    fixture.dom.window.close();
  });

  it("probes same-origin link health with HEAD requests", async () => {
    const fixture = await page('<a href="/ok">好</a><a href="/bad">坏</a><a href="https://elsewhere.test/x">外站</a>');
    fixture.dom.window.fetch = async (href) => (href.includes("/ok") ? { ok: true } : { ok: false });
    const result = await fixture.run("link-health-probe");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("正常 1 条");
    expect(result.message).toContain("失效 1 条");
    expect(result.message).toContain("跳过外站 1 条");
    fixture.dom.window.close();
  });

  it("injects a reading progress bar into the page", async () => {
    const fixture = await page("<main><p>长文</p></main>");
    const result = await fixture.run("page-reading-progress");
    expect(result.ok).toBe(true);
    expect(fixture.dom.window.document.querySelector("[data-yunai-reading-progress]")).not.toBeNull();
    fixture.dom.window.close();
  });

  it("assigns heading ids and downloads an anchor map", async () => {
    const fixture = await page("<main><h1>项目概览</h1><h2>部署步骤</h2><h2>部署步骤</h2></main>");
    const result = await fixture.run("heading-anchor-map");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("3 个标题锚点");
    const headings = fixture.dom.window.document.querySelectorAll("h1,h2");
    expect(headings[0].id).toBe("项目概览");
    expect(headings[1].id).toBe("部署步骤");
    expect(headings[2].id).toBe("部署步骤-1");
    expect(fixture.downloads).toEqual(["标题锚点清单.txt"]);
    fixture.dom.window.close();
  });

  it("starts a page change watcher and injects the notice", async () => {
    const fixture = await page("<main><p>审批状态：待处理</p></main>");
    const result = await fixture.run("page-change-watch");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("监视");
    expect(fixture.dom.window.document.querySelector("[data-yunai-change-watch]")).not.toBeNull();
    fixture.dom.window.document.querySelector("main p").textContent = "审批状态：已通过";
    fixture.dom.window.close();
  });

  it("highlights multiple date formats via CSS Highlight", async () => {
    const fixture = await page("<main><p>开始 2026/11/2，结束 2026年11月3日。无效日期 2026-02-30。</p></main>");
    const highlights = new Map();
    fixture.dom.window.CSS = { highlights };
    fixture.dom.window.Highlight = class { constructor(...ranges) { this.ranges = ranges; } };
    const result = await fixture.run("date-normalize");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("2 处日期");
    expect(highlights.get("yunai-date").ranges).toHaveLength(2);
    fixture.dom.window.close();
  });

  it("expands collapsed details and collapsed buttons", async () => {
    const fixture = await page('<main><details><summary>更多</summary><p>隐藏内容</p></details><button aria-expanded="false">展开</button></main>');
    const result = await fixture.run("expand-all-collapsed");
    expect(result.ok).toBe(true);
    expect(fixture.dom.window.document.querySelector("details").open).toBe(true);
    expect(fixture.dom.window.document.querySelector('button[aria-expanded="false"]')).toBeNull();
    fixture.dom.window.close();
  });

  it("counts Chinese characters and paragraphs in the main content", async () => {
    const fixture = await page("<main><p>今天天气很好</p><p>我们一起去公园散步好吗</p></main>");
    const result = await fixture.run("page-word-counter");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("中文字符 17 个");
    expect(result.message).toContain("段落 2 个");
    fixture.dom.window.close();
  });

  it("normalizes the selected QR text into a clean URL", async () => {
    const fixture = await page("<main><p>二维码内容</p></main>");
    fixture.dom.window.getSelection = () => ({ toString: () => "  www.example.com/docs?x=1  " });
    const result = await fixture.run("qr-decode-selection");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("https://www.example.com/docs?x=1");
    fixture.dom.window.close();
  });

  it("inventories images and marks ones without alt text", async () => {
    const fixture = await page('<p><img src="a.png" alt="示意"><img src="b.png"><img src="c.png"></p>');
    const result = await fixture.run("ocr-image-alt");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("共 3 张图片");
    expect(result.message).toContain("含 alt 1 张");
    expect(result.message).toContain("无 alt 2 张");
    const marked = fixture.dom.window.document.querySelectorAll("img[data-yunai-alt-hint]");
    expect(marked).toHaveLength(2);
    fixture.dom.window.close();
  });

  it("exports cleaned main content without scripts, executable attributes, form values or remote resources", async () => {
    const fixture = await page('<title>批注存档</title><main><h1>交付说明</h1><p data-yunai-keyword="x">上线步骤</p></main>');
    const result = await fixture.run("export-annotated-html");
    expect(result.ok).toBe(true);
    expect(fixture.downloads).toHaveLength(1);
    expect(fixture.downloads[0]).toMatch(/\.html$/);
    const html = fixture.downloadedText();
    expect(html).toContain("批注存档");
    expect(html).toContain("上线步骤");
    expect(html).toContain("data-yunai-keyword");
    fixture.dom.window.close();
  });

  it("does not instantiate page custom elements while exporting", async () => {
    const fixture = await page('<main><business-card>业务文字</business-card></main>');
    let constructions = 0;
    fixture.dom.window.customElements.define("business-card", class extends fixture.dom.window.HTMLElement { constructor() { super(); constructions++; } });
    const before = constructions;
    await fixture.run("export-annotated-html");
    expect(constructions).toBe(before);
    expect(fixture.downloadedText()).toContain("业务文字");
    fixture.dom.window.close();
  });

  it("removes active content from an HTML export and escapes page metadata", async () => {
    const fixture = await page('<title>&lt;img src=x onerror=alert(1)&gt;</title><main><script>alert(1)</script><iframe src="https://remote.test"></iframe><form><input value="private-value"></form><p onclick="alert(1)" style="background:url(https://remote.test/x)">保留正文</p><a href="javascript:alert(1)">危险链接</a><img src="https://remote.test/x" alt="示意图"><a href="/docs">正常链接</a></main>');
    await fixture.run("export-annotated-html");
    const output = new JSDOM(fixture.downloadedText());
    expect(output.window.document.querySelectorAll("script,iframe,form,input,img,[onclick],[style]")).toHaveLength(0);
    expect(output.window.document.querySelector('[href^="javascript:"]')).toBeNull();
    expect(output.window.document.querySelector('a[href="https://intranet.example.test/docs"]')).not.toBeNull();
    expect(output.window.document.body.textContent).toContain("保留正文");
    expect(output.window.document.body.textContent).not.toContain("private-value");
    expect(output.window.document.querySelector('meta[http-equiv="Content-Security-Policy"]')).not.toBeNull();
    output.window.close(); fixture.dom.window.close();
  });

  it("reports password strength without exposing the plaintext", async () => {
    const fixture = await page('<form><input type="password" value="Abc123!xyz"></form>');
    const result = await fixture.run("password-strength-guide");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("强度");
    expect(result.message).toContain("长度 10");
    expect(result.message).not.toContain("Abc123!xyz");
    fixture.dom.window.close();
  });

  it("counts CSS class usage frequencies", async () => {
    const fixture = await page('<div class="card"><span class="card title"></span><p class="title"></p></div>');
    const result = await fixture.run("css-class-inventory");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("card×2");
    expect(result.message).toContain("title×2");
    fixture.dom.window.close();
  });

  it("audits inline style attributes", async () => {
    const fixture = await page('<div style="width:10px;float:left"></div><p style="width:20px;color:red"></p><span></span>');
    const result = await fixture.run("inline-style-audit");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("2 个含 style 属性的元素");
    expect(result.message).toContain("width×2");
    fixture.dom.window.close();
  });

  it("formats and highlights JSON inside a pre block", async () => {
    const fixture = await page('<pre>{"a":1,"b":[true,null]}</pre>');
    fixture.dom.window.getSelection = () => ({ toString: () => "" });
    const result = await fixture.run("json-format-highlight");
    expect(result.ok).toBe(true);
    const pre = fixture.dom.window.document.querySelector("pre");
    expect(pre.getAttribute("data-yunai-json-formatted")).toBe("true");
    expect(pre.textContent).toContain('\n  "a": 1');
    expect(pre.innerHTML).toContain("<span");
    fixture.dom.window.close();
  });

  it("forces lazy images to load eagerly", async () => {
    const fixture = await page('<img src="a.png" loading="lazy"><img src="b.png" loading="eager">');
    const result = await fixture.run("lazy-load-images");
    expect(result.ok).toBe(true);
    expect(result.message).toContain("已强制加载 1 张");
    const imgs = fixture.dom.window.document.querySelectorAll("img");
    expect(imgs[0].getAttribute("loading")).toBe("eager");
    expect(imgs[1].getAttribute("loading")).toBe("eager");
    fixture.dom.window.close();
  });

  it("copies visible body text excluding navigation", async () => {
    const fixture = await page("<nav>导航菜单</nav><main><p>正文第一段</p><p>正文第二段</p></main><footer>版权</footer>");
    let copiedText = "";
    Object.defineProperty(fixture.dom.window.navigator, "clipboard", {
      value: { writeText: (text) => { copiedText = text; return Promise.resolve(); } },
      configurable: true
    });
    const result = await fixture.run("copy-visible-text");
    expect(result.ok).toBe(true);
    expect(copiedText).toContain("正文第一段");
    expect(copiedText).not.toContain("导航菜单");
    expect(copiedText).not.toContain("版权");
    expect(result.message).toContain(`${copiedText.length} 字符`);
    fixture.dom.window.close();
  });

  it("injects print styles and calls window.print", async () => {
    const fixture = await page("<main><h1>纸质存档</h1></main>");
    let printed = 0;
    fixture.dom.window.print = () => { printed += 1; };
    const result = await fixture.run("print-friendly-view");
    expect(result.ok).toBe(true);
    expect(printed).toBe(1);
    const style = fixture.dom.window.document.getElementById("yunai-print-friendly-style");
    expect(style).not.toBeNull();
    expect(style.textContent).toContain("@media print");
    expect(style.textContent).toContain("border: 1px solid #000");
    fixture.dom.window.close();
  });
});
