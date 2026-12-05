// @vitest-environment jsdom
import { expect, it } from "vitest";
import { collectReadablePageText } from "./pageText";

it("浏览器工具只采集正文，排除输入字段、可编辑区域和助手内容", () => {
  document.body.innerHTML = `<main>正文内容<p>事实说明</p></main><input value="private"><textarea>草稿</textarea>
    <form>表单记录</form><div contenteditable="true">正在编辑</div><div role="textbox">输入区域</div>
    <div id="yunai-extension-root">对话历史</div><script>hidden</script>`;
  expect(collectReadablePageText(16001, true)).toBe("正文内容\n事实说明");
  expect(collectReadablePageText(3, true)).toBe("正文内");
});

it("父级或更高祖先隐藏时排除后代文字", () => {
  document.body.innerHTML = `<main><p>可见正文</p><div style="display:none"><section><span>隐藏区块</span></section></div>
    <div style="opacity:0"><span>透明区块</span></div><div style="visibility:hidden"><span>不可见区块</span></div>
    <div><span>可见后文</span></div></main>`;
  expect(collectReadablePageText()).toBe("可见正文\n可见后文");
  expect(collectReadablePageText(16001, true)).toBe("可见正文\n可见后文");
});
