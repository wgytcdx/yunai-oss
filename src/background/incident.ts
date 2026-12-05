import { allowedPage, ensurePageTools, sendToFrames } from "./pageTools";
import { appendIncidentEvent, INCIDENT_ALARM, INCIDENT_KEY, type IncidentEvent, type IncidentRecord } from "../shared/incident";
let queue: Promise<unknown> = Promise.resolve(), commands: Promise<unknown> = Promise.resolve(), networkListening=false;
async function current(): Promise<IncidentRecord|undefined>{return (await chrome.storage.session.get(INCIDENT_KEY))[INCIDENT_KEY];}
async function mutate(operation:(record:IncidentRecord)=>void):Promise<void>{
  const next=queue.catch(()=>undefined).then(async()=>{const record=await current();if(!record)return;operation(record);await chrome.storage.session.set({[INCIDENT_KEY]:record});});
  queue=next;await next;
}
async function replaceRecord(record?:IncidentRecord):Promise<void>{
  const next=queue.catch(()=>undefined).then(()=>record ? chrome.storage.session.set({[INCIDENT_KEY]:record}) : chrome.storage.session.remove(INCIDENT_KEY));
  queue=next;await next;
}
async function add(tabId:number,event:Omit<IncidentEvent,"id">,sessionId?:string):Promise<void>{
  await mutate(record=>{if(record.tabId===tabId && (!sessionId || record.id===sessionId) && (event.kind!=="network"||record.networkEnabled))appendIncidentEvent(record,event);});
}
async function stop(reason:string):Promise<void>{
  const record=await current();if(!record)return;
  await mutate(value=>{value.active=false;value.stoppedAt=Date.now();value.status=reason;});
  await chrome.alarms.clear(INCIDENT_ALARM);
  await sendToFrames(record.tabId,{type:"yunai:incident:stop"});
  await chrome.scripting.executeScript({target:{tabId:record.tabId,allFrames:true},world:"MAIN",func:stopPageDiagnostics}).catch(()=>undefined);
}
export function stopPageDiagnostics():void {
  const win=window as Window & {__yunaiIncidentCleanup?:()=>void};win.__yunaiIncidentCleanup?.();delete win.__yunaiIncidentCleanup;
}
export function startPageDiagnostics(sessionId:string):void {
  const win=window as Window & {__yunaiIncidentCleanup?:()=>void};
  win.__yunaiIncidentCleanup?.();
  const post=(text:string)=>{try{window.postMessage({type:"yunai:incident:diagnostic",sessionId,text:text.slice(0,3000)},location.origin);}catch{/* page behavior stays intact */}};
  const onError=(event:ErrorEvent)=>post(event.message+" · "+event.filename+":"+event.lineno+":"+event.colno);
  const onReject=(event:PromiseRejectionEvent)=>post("Unhandled rejection: "+(event.reason instanceof Error?event.reason.message:typeof event.reason==="string"?event.reason:"[对象，未采集]"));
  const original=console.error;
  const wrapper=(...args:unknown[])=>{original.apply(console,args);post(args.map(arg=>typeof arg==="string"?arg:arg instanceof Error?arg.message:"[对象，未采集]").join(" "));};
  console.error=wrapper;window.addEventListener("error",onError);window.addEventListener("unhandledrejection",onReject);
  win.__yunaiIncidentCleanup=()=>{window.removeEventListener("error",onError);window.removeEventListener("unhandledrejection",onReject);if(console.error===wrapper)console.error=original;};
}
async function enablePage(tabId:number,id:string):Promise<void>{
  await ensurePageTools(tabId);await sendToFrames(tabId,{type:"yunai:incident:start",id});
  await chrome.scripting.executeScript({target:{tabId,allFrames:true},world:"MAIN",func:startPageDiagnostics,args:[id]});
}
async function installNetwork():Promise<void>{
  if(networkListening)return;
  networkListening=true;
  if(!await chrome.permissions.contains({permissions:["webRequest"]})){networkListening=false;return;}
  chrome.webRequest.onCompleted.addListener(details=>{if(details.statusCode>=400)void add(details.tabId,{at:Date.now(),kind:"network",
    text:details.method+" HTTP "+details.statusCode+" · "+details.type,url:details.url});},{urls:["<all_urls>"]});
  chrome.webRequest.onErrorOccurred.addListener(details=>{void add(details.tabId,{at:Date.now(),kind:"network",
    text:details.method+" "+details.error+" · "+details.type,url:details.url});},{urls:["<all_urls>"]});
}
export function registerIncident():void{
  void installNetwork();
  chrome.permissions.onAdded.addListener(()=>void installNetwork());
  chrome.alarms.onAlarm.addListener(alarm=>{if(alarm.name===INCIDENT_ALARM)void stop("已达到 15 分钟，记录自动停止");});
  chrome.tabs.onRemoved.addListener(tabId=>{void current().then(record=>{if(record?.tabId===tabId&&record.active)void stop("页面已关闭，记录停止");});});
  chrome.webNavigation.onCompleted.addListener(details=>{
    if(details.frameId!==0)return;
    void current().then(async record=>{
      if(!record?.active||record.tabId!==details.tabId)return;
      if(new URL(details.url).origin!==new URL(record.page).origin){await stop("页面跳转到其他站点，记录已停止");return;}
      try{await allowedPage(details.url);await enablePage(details.tabId,record.id);
        await add(details.tabId,{kind:"navigation",at:Date.now(),text:"页面导航完成",url:details.url});}
      catch{await stop("页面不可访问，记录已停止");}
    });
  });
  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    if(!message?.type?.startsWith("yunai:incident:")||["yunai:incident:start","yunai:incident:stop"].includes(message.type))return false;
    const run=async()=>{
      if(sender.id!==chrome.runtime.id)throw new Error("来源无效");
      const action=message.type.slice(15),data=message.payload||{},record=await current();
      const extension=sender.url?.startsWith(chrome.runtime.getURL(""));
      if(!extension){
        if(!sender.tab?.id||!sender.url)throw new Error("需要记录页面");await allowedPage(sender.url);
        if(action==="hello")return record?.active&&record.tabId===sender.tab.id?{id:record.id}:null;
        if(!record?.active||record.tabId!==sender.tab.id||record.id!==data.id)throw new Error("记录会话已结束");
        if(new URL(sender.url).origin!==new URL(record.page).origin)throw new Error("记录站点不匹配");
        if(action==="event"){if(!["action","error"].includes(data.kind))throw new Error("事件类型无效");
          await add(record.tabId,{kind:data.kind,at:Date.now(),text:String(data.text),url:sender.url},record.id);return;}
        if(action==="stopCapture"){await stop("记录已停止");return;}
        if(action==="screenshot"){
          const tab=await chrome.tabs.get(record.tabId);if(!tab.active)throw new Error("请在记录页面点击截图");
          const image=await chrome.tabs.captureVisibleTab(tab.windowId,{format:"jpeg",quality:65});
          const active=await chrome.tabs.query({windowId:tab.windowId,active:true});
          if(active[0]?.id!==record.tabId)throw new Error("页面已切换，截图未保存");
          await add(record.tabId,{kind:"screenshot",at:Date.now(),text:"用户手动截图，请核对敏感内容",image},record.id);return;
        }
        throw new Error("不允许的记录操作");
      }
      if(action==="state")return record||null;
      if(action==="begin"){
        if(record?.active)throw new Error("请先停止当前记录");
        const tab=await chrome.tabs.get(Number(data.tabId));await allowedPage(tab.url||"");
        const value:IncidentRecord={id:crypto.randomUUID(),tabId:tab.id!,page:tab.url!,title:tab.title||"当前页面",
          startedAt:Date.now(),active:true,networkEnabled:Boolean(data.network)&&await chrome.permissions.contains({permissions:["webRequest"]}),status:"正在记录",events:[]};
        await replaceRecord(value);
        try{await enablePage(tab.id!,value.id);await chrome.alarms.create(INCIDENT_ALARM,{delayInMinutes:15});}
        catch(error){await stop("无法开始记录，请刷新页面后重试");throw error;}
        await chrome.tabs.update(tab.id!,{active:true});return;
      }
      if(action==="end"){await stop("记录已停止，可预览和导出");return;}
      if(action==="clear"){await stop("已清空");await replaceRecord();return;}
      throw new Error("未知记录操作");
    };
    const pending=commands.catch(()=>undefined).then(run);commands=pending;
    void pending.then(result=>reply({ok:true,result})).catch(error=>reply({ok:false,error:error instanceof Error?error.message:String(error)}));
    return true;
  });
}
