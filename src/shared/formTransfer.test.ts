// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyTransfer, prepareTransfer, readField, undoTransfer, type TransferRow } from "./formTransfer";
import { mappingFromCards, validateDestinations, type FieldCard } from "./fieldTransfer";
import type { PageTarget } from "./pageTools";
import { elementLabel } from "./domTargets";
const target = (id:string, tag="INPUT"): PageTarget => ({selector:"#"+id,tag,label:"",text:"",frameUrl:"https://oa.internal/form"});
const row = (id:string,value:string,expected="",tag="INPUT"): TransferRow => ({label:id,target:target(id,tag),value,expected});
describe("previewed form transfer",()=>{
  beforeEach(()=>{
    document.body.innerHTML = '<input id="name" value=""><textarea id="detail">旧说明</textarea><select id="priority"><option value="low">低</option><option value="high">高</option></select><input id="flag" type="checkbox">';
    vi.spyOn(HTMLElement.prototype,"getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
  });
  it("previews without writes and fills text, select and checkbox with undo to initially empty values",()=>{
    const plan = prepareTransfer([row("name","项目A"),row("detail","新说明","旧说明","TEXTAREA"),row("priority","高","low","SELECT"),row("flag","是","false")]);
    expect(document.querySelector<HTMLInputElement>("#name")!.value).toBe("");
    const changed:string[]=[]; document.querySelector("#name")!.addEventListener("input",()=>changed.push("input"));
    applyTransfer(plan); expect(document.querySelector<HTMLInputElement>("#name")!.value).toBe("项目A"); expect(document.querySelector<HTMLInputElement>("#flag")!.checked).toBe(true); expect(document.querySelector<HTMLSelectElement>("#priority")!.value).toBe("high"); expect(changed).toEqual(["input"]);
    undoTransfer(plan); expect(document.querySelector<HTMLInputElement>("#name")!.value).toBe(""); expect(document.querySelector<HTMLTextAreaElement>("#detail")!.value).toBe("旧说明");
  });
  it("preflights every target before writing and preserves later edits on undo",()=>{
    const plan=prepareTransfer([row("name","项目A"),row("detail","新说明","旧说明","TEXTAREA")]);
    const detail=document.querySelector<HTMLTextAreaElement>("#detail")!; detail.value="用户修改";
    expect(()=>applyTransfer(plan)).toThrow("已经变化");expect(document.querySelector<HTMLInputElement>("#name")!.value).toBe("");
    detail.value="旧说明";applyTransfer(plan);detail.value="后续编辑";expect(()=>undoTransfer(plan)).toThrow("已经变化");expect(detail.value).toBe("后续编辑");
  });
  it.each([
    ['disabled placeholder', '<option value="" disabled selected>请选择</option><option value="high">高</option>', ''],
    ['disabled group', '<optgroup disabled><option value="legacy" selected>旧状态</option></optgroup><option value="high">高</option>', 'legacy'],
    ['no selection', '<option value="high">高</option>', '']
  ])("restores a select with %s together with the other fields",(_name,options,before)=>{
    const select=document.querySelector<HTMLSelectElement>("#priority")!;select.innerHTML=options;select.value=before;
    const plan=prepareTransfer([row("name","项目A"),row("priority","高",before,"SELECT")]);
    applyTransfer(plan);expect(select.value).toBe("high");
    undoTransfer(plan);expect(select.value).toBe(before);expect(document.querySelector<HTMLInputElement>("#name")!.value).toBe("");
    if(before==="" && !select.querySelector('option[value=""]'))expect(select.selectedIndex).toBe(-1);
  });
  it("does not partially undo when the original select option has been removed",()=>{
    const select=document.querySelector<HTMLSelectElement>("#priority")!;
    select.innerHTML='<option value="legacy" disabled selected>旧状态</option><option value="high">高</option>';
    const plan=prepareTransfer([row("name","项目A"),row("priority","高","legacy","SELECT")]);applyTransfer(plan);
    select.querySelector('option[value="legacy"]')!.remove();
    expect(()=>undoTransfer(plan)).toThrow();expect(select.value).toBe("high");expect(document.querySelector<HTMLInputElement>("#name")!.value).toBe("项目A");
  });
  it("still rejects disabled options as new source values",()=>{
    document.querySelector("select")!.insertAdjacentHTML("beforeend",'<option value="legacy" disabled>旧状态</option><optgroup disabled><option value="archived">已归档</option></optgroup>');
    expect(()=>prepareTransfer([row("priority","旧状态","low","SELECT")])).toThrow("唯一");
    expect(()=>prepareTransfer([row("priority","已归档","low","SELECT")])).toThrow("唯一");
  });
  it("rolls back earlier fields if input handling replaces a later control",()=>{
    const name=document.querySelector<HTMLInputElement>("#name")!;
    const plan=prepareTransfer([row("name","项目A"),row("detail","新说明","旧说明","TEXTAREA")]);
    name.addEventListener("input",()=>document.querySelector("#detail")?.remove(),{once:true});
    expect(()=>applyTransfer(plan)).toThrow("已恢复");expect(name.value).toBe("");
  });
  it("rejects blank sources, duplicate targets, ambiguous options and private/read-only fields",()=>{
    expect(()=>prepareTransfer([row("name","")])).toThrow("空");expect(()=>prepareTransfer([row("name","A"),row("name","B")])).toThrow("重复");
    document.querySelector("select")!.insertAdjacentHTML("beforeend",'<option value="other">高</option>');expect(()=>prepareTransfer([row("priority","高","low","SELECT")])).toThrow("唯一");
    document.querySelector<HTMLInputElement>("#name")!.readOnly=true;expect(()=>prepareTransfer([row("name","A")])).toThrow("不可回填");
    document.body.innerHTML='<textarea id="secret" name="password">秘密</textarea>';expect(()=>readField(document.querySelector("textarea")!)).toThrow("不可读取");
  });
  it("stores mappings without field values and rejects cross-frame/duplicate destinations",()=>{
    const location={tabId:1,frameId:0,documentId:"doc",page:target("name").frameUrl,target:target("name")};
    const card:FieldCard={id:"one",label:"项目编号",value:"PRIVATE-NEW",before:"PRIVATE-OLD",source:{...location,target:{...target("name"),text:"PRIVATE-TEXT",label:"PRIVATE-LABEL"}},destination:location};
    const mapping=mappingFromCards("常用映射",[card]);expect(JSON.stringify(mapping)).not.toContain("PRIVATE");
    expect(()=>validateDestinations([card,{...card,id:"two"}])).toThrow("同一个字段");
    expect(()=>validateDestinations([card,{...card,id:"two",destination:{...location,frameId:2,target:target("detail","TEXTAREA")}}])).toThrow("同一个页面");
  });
  it("keeps wrapped textarea values and select options out of field names",()=>{
    document.body.innerHTML='<label>需求说明<textarea>PRIVATE-VALUE</textarea></label><label>优先级<select><option>机密选项</option></select></label><textarea name="description">PRIVATE-OTHER</textarea>';
    expect(elementLabel(document.querySelector("textarea")!)).toBe("需求说明");
    expect(elementLabel(document.querySelector("select")!)).toBe("优先级");
    expect(elementLabel(document.querySelector('textarea[name="description"]')!)).toBe("description");
  });
});
