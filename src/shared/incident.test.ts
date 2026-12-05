import {describe,expect,it} from "vitest";
import {appendIncidentEvent,cleanUrl,redactDiagnostic,incidentHtml,incidentMarkdown,type IncidentRecord} from "./incident";
const record=():IncidentRecord=>({id:"test",tabId:1,page:"https://oa.test/app?token=hidden",title:"测试",startedAt:1,active:true,networkEnabled:true,status:"记录中",events:[]});
describe("incident reports",()=>{
  it("removes URL credentials, queries, fragments and known credential patterns",()=>{
    expect(cleanUrl("https://user:secret@oa.test/app?token=x#private")).toBe("https://oa.test/app");
    const result=redactDiagnostic("Bearer abc.def token=secret password:123 https://oa.test/fail?api_key=abc");
    expect(result).not.toContain("abc");expect(result).not.toContain("secret");expect(result).not.toContain("123");
  });
  it("caps event collection and ignores records after stop",()=>{
    const item=record();for(let i=0;i<210;i++)appendIncidentEvent(item,{at:i,kind:"action",text:"点击"});
    expect(item.events).toHaveLength(200);item.active=false;appendIncidentEvent(item,{at:999,kind:"error",text:"late"});
    expect(item.events).toHaveLength(200);
  });
  it("exports only selected evidence and escapes report HTML",()=>{
    const item=record();appendIncidentEvent(item,{at:1,kind:"error",text:"<script>alert(1)</script>"});
    appendIncidentEvent(item,{at:2,kind:"action",text:"未选择的敏感信息"});
    const selected=new Set([item.events[0].id]);
    const markdown=incidentMarkdown(item,"<img onerror=alert(1)>","失败",selected);
    expect(markdown).not.toContain("未选择");expect(markdown).not.toContain("token=hidden");
    const html=incidentHtml(item,"<img onerror=alert(1)>","失败",selected);
    expect(html).not.toContain("<script>");expect(html).not.toContain("<img onerror");expect(html).toContain("&lt;script&gt;");
  });
  it("bounds screenshot storage",()=>{
    const item=record();for(let i=0;i<3;i++)appendIncidentEvent(item,{at:i,kind:"screenshot",text:"截图",image:"data:image/jpeg;base64,YQ=="});
    expect(()=>appendIncidentEvent(item,{at:4,kind:"screenshot",text:"截图",image:"data:image/jpeg;base64,YQ=="})).toThrow("3 张");
  });
});
