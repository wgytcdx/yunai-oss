import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { registerFieldTransfer } from "./fieldTransfer";
import { TRANSFER_KEY, emptyTransfer } from "../shared/fieldTransfer";
vi.mock("./pageTools",()=>({allowedPage:async()=>undefined,ensurePageTools:async()=>undefined,sendToFrames:async()=>undefined}));
let listener: (message:any,sender:any,reply:(value:any)=>void)=>boolean;
let session: Record<string,any>, local: Record<string,any>, send: ReturnType<typeof vi.fn>;
const page="https://oa.test/form", target={selector:"#name",tag:"INPUT",label:"项目",text:"",frameUrl:page};
const location={tabId:1,frameId:0,documentId:"doc-one",page,target};
const extension={id:"ext",url:"chrome-extension://ext/tools.html",tab:{id:99}};
const call=(action:string,payload:object={},sender=extension)=>new Promise<any>(resolve=>listener({type:"yunai:transfer:"+action,payload},sender,resolve));
beforeEach(()=>{
  session={[TRANSFER_KEY]:{...emptyTransfer(),cards:[{id:"card",label:"项目",value:"项目A",source:location,destination:location,before:""}]}};local={};
  send=vi.fn(async(_tab,message)=>({ok:true,result:message.type==="yunai:transfer:prepare"?[{label:"项目",before:"",after:"项目A"}]:undefined}));
  vi.stubGlobal("chrome",{runtime:{id:"ext",getURL:(value:string)=>"chrome-extension://ext/"+value,onMessage:{addListener:(value:typeof listener)=>listener=value}},
    storage:{session:{get:async()=>structuredClone(session),set:async(value:any)=>Object.assign(session,structuredClone(value))},local:{get:async()=>structuredClone(local),set:async(value:any)=>Object.assign(local,structuredClone(value))}},
    webNavigation:{getAllFrames:async()=>[{frameId:0,url:page,documentId:"doc-one"}]},tabs:{sendMessage:send,get:async(id:number)=>({id,url:page}),update:async()=>undefined}});
  registerFieldTransfer();
});
afterEach(()=>vi.unstubAllGlobals());
describe("field transfer command boundary",()=>{
  it("requires a current preview and consumes it before writing to a precise document",async()=>{
    expect((await call("apply",{id:"missing"})).ok).toBe(false);expect(send).not.toHaveBeenCalled();
    expect((await call("preview")).ok).toBe(true);const id=session[TRANSFER_KEY].preview.id;
    expect((await call("apply",{id})).ok).toBe(true);expect(send).toHaveBeenLastCalledWith(1,{type:"yunai:transfer:applyPage",payload:{id}},{documentId:"doc-one"});
    expect((await call("apply",{id})).ok).toBe(false);expect(send.mock.calls.filter(([,m])=>m.type==="yunai:transfer:applyPage")).toHaveLength(1);
  });
  it("invalidates previews on source changes and refuses business-page write requests",async()=>{
    await call("preview");const id=session[TRANSFER_KEY].preview.id;
    await call("update",{id:"card",label:"项目",value:"项目B"});expect(session[TRANSFER_KEY].preview).toBeUndefined();
    expect((await call("apply",{id})).ok).toBe(false);
    expect((await call("preview",{}, {id:"ext",url:page,tab:{id:1}})).ok).toBe(false);
  });
  it("rejects forged picker results and preserves a preview after an uncertain fill",async()=>{
    const forged=await call("picked",{id:"wrong",field:{value:"payload"},target},{id:"ext",url:page,tab:{id:1}});
    expect(forged.ok).toBe(false);expect(session[TRANSFER_KEY].cards).toHaveLength(1);
    await call("preview");const id=session[TRANSFER_KEY].preview.id;
    send.mockRejectedValueOnce(new Error("document disappeared"));expect((await call("apply",{id})).ok).toBe(false);
    expect(session[TRANSFER_KEY].preview.id).toBe(id);expect((await call("apply",{id})).ok).toBe(true);
  });
  it("preserves destination field bindings after undo so users can edit and re-apply",async()=>{
    await call("preview");const id=session[TRANSFER_KEY].preview.id;
    expect((await call("apply",{id})).ok).toBe(true);
    expect((await call("undo")).ok).toBe(true);
    expect(session[TRANSFER_KEY].cards[0].destination).toEqual(location);
  });
});
