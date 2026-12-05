import { describe, expect, it } from "vitest";
import { formatHelpPackage, helpApplies, parseHelpPackage, validateHelp, type SiteHelp } from "./siteHelp";
const entry: SiteHelp = { id:"help-1",title:"项目编号",body:"填项目号，不是工单号",page:"https://oa.test/app?id=1#detail",
  scope:"page",target:{selector:"#project",tag:"INPUT",label:"项目编号",text:"",frameUrl:"https://oa.test/app?id=1#detail"},
  source:"personal",author:"平台管理员",version:"2",updatedAt:1,enabled:true };
describe("site help packages",()=>{
  it("matches exact routes by default and never leaks to other origins",()=>{
    expect(helpApplies(entry,entry.page)).toBe(true);
    expect(helpApplies(entry,"https://oa.test/app?id=2#detail")).toBe(false);
    expect(helpApplies({...entry,scope:"site"},"https://oa.test/another")).toBe(true);
    expect(helpApplies({...entry,scope:"site"},"https://other.test/app")).toBe(false);
  });
  it("imports declarative data only, with deterministic IDs and provenance",()=>{
    const values=parseHelpPackage(formatHelpPackage([entry]));
    expect(values[0]).toMatchObject({id:"help-1",source:"organization",author:"平台管理员",version:"2"});
    expect(values[0].target.text).toBe("");
    expect(()=>parseHelpPackage(JSON.stringify({format:"yunai-site-help",version:1,entries:[entry,entry]}))).toThrow("重复");
  });
  it("rejects oversized, foreign-frame, credential and script URLs",()=>{
    expect(()=>parseHelpPackage("x".repeat(512001))).toThrow("500KB");
    expect(()=>validateHelp({...entry,page:"javascript:alert(1)"})).toThrow();
    expect(()=>validateHelp({...entry,page:"https://user:secret@oa.test/"})).toThrow();
    expect(()=>validateHelp({...entry,target:{...entry.target,frameUrl:"https://other.test/"}})).toThrow("同一站点");
  });
});
