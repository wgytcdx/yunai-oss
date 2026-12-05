import { allowedPage, ensurePageTools, sendToFrames } from "./pageTools";
import { sameDocument, type PageTarget } from "../shared/pageTools";
import { emptyTransfer, fieldText, mappingFromCards, MAPPINGS_KEY, TRANSFER_KEY, validateDestinations, validateFieldTarget,
  type FieldLocation, type FieldMapping, type TransferState } from "../shared/fieldTransfer";
let queue: Promise<unknown> = Promise.resolve();
async function send(location: FieldLocation, type: string, payload: object): Promise<any> {
  await allowedPage(location.page);
  const frames = await chrome.webNavigation.getAllFrames({tabId:location.tabId}) || [];
  if (!frames.some(f=>f.frameId === location.frameId && sameDocument(f.url,location.page))) throw new Error("目标页面已变化，请重新标注。");
  const response = await chrome.tabs.sendMessage(location.tabId,{type:"yunai:transfer:"+type,payload},location.documentId ? {documentId:location.documentId} : {frameId:location.frameId});
  if (!response?.ok) throw new Error(response?.error || "页面未响应，请重新选择字段。");
  return response.result;
}
async function mappingLocation(tabId: number, target: PageTarget): Promise<FieldLocation> {
  await allowedPage(target.frameUrl);
  const frames = (await chrome.webNavigation.getAllFrames({tabId}) || []).filter(f=>sameDocument(f.url,target.frameUrl));
  if (frames.length !== 1) throw new Error("映射页面地址或框架不匹配，请打开保存映射时的页面。");
  return {tabId,frameId:frames[0].frameId,documentId:frames[0].documentId,page:frames[0].url,target:validateFieldTarget(target)};
}
export function registerFieldTransfer(): void {
  chrome.runtime.onMessage.addListener((message,sender,reply)=>{
    if (!message?.type?.startsWith("yunai:transfer:") || ["pick","stopPick","read","prepare","applyPage","undoPage"].includes(message.type.slice(15))) return false;
    const run = async () => {
      if (sender.id !== chrome.runtime.id) throw new Error("来源无效");
      const action = message.type.slice(15), data = message.payload || {};
      const state: TransferState = (await chrome.storage.session.get(TRANSFER_KEY))[TRANSFER_KEY] || emptyTransfer();
      const storedMappings = (await chrome.storage.local.get(MAPPINGS_KEY))[MAPPINGS_KEY];
      const mappings: FieldMapping[] = Array.isArray(storedMappings)
        ? storedMappings.filter((item): item is FieldMapping => Boolean(item && typeof item === "object" && typeof item.id === "string" && typeof item.name === "string" && Array.isArray(item.rows)))
        : [];
      const save = () => chrome.storage.session.set({[TRANSFER_KEY]:state});
      if (action === "picked" || action === "cancelPick") {
        const pending = state.pending;
        if (!pending || pending.id !== data.id || pending.tabId !== sender.tab?.id || !sender.url) throw new Error("选取会话已结束");
        await allowedPage(sender.url);
        if (action === "picked") {
          const target = validateFieldTarget(data.target);
          if (target.frameUrl !== sender.url) throw new Error("字段所在页面不匹配");
          const location: FieldLocation = {tabId:pending.tabId,frameId:sender.frameId || 0,documentId:sender.documentId,page:sender.url,target};
          if (pending.kind === "source") {
            if (state.cards.length >= 20) throw new Error("一次最多收集 20 个字段");
            state.cards.push({id:crypto.randomUUID(),label:String(data.field?.label || "字段").slice(0,80),value:fieldText(data.field?.value),source:location});
          } else {
            const card = state.cards.find(c=>c.id === pending.cardId); if (!card) throw new Error("来源字段已被移除");
            card.destination = location; card.before = String(data.field?.value ?? "").slice(0,12000);
          }
          state.status = "已选取字段，核对来源并指定目标后预览";
        } else state.status = "已取消选取";
        state.pending = undefined; state.preview = undefined; await save();
        await sendToFrames(pending.tabId,{type:"yunai:transfer:stopPick"});
        if (pending.workbenchTabId) await chrome.tabs.update(pending.workbenchTabId,{active:true}); return;
      }
      if (!sender.url?.startsWith(chrome.runtime.getURL(""))) throw new Error("请在网页工具中操作字段搬运");
      if (action === "state") return {state,mappings};
      if (action === "begin") {
        if (!["source","destination"].includes(data.kind)) throw new Error("选取方式无效");
        const tabId = Number(data.tabId), tab = await chrome.tabs.get(tabId); await allowedPage(tab.url || ""); await ensurePageTools(tabId);
        const card = state.cards.find(c=>c.id === data.cardId);
        if (data.kind === "destination" && !card) throw new Error("请先选择来源字段");
        if (state.pending) await sendToFrames(state.pending.tabId,{type:"yunai:transfer:stopPick"});
        const id = crypto.randomUUID(); state.pending = {id,tabId,kind:data.kind,cardId:card?.id,workbenchTabId:sender.tab?.id}; state.preview = undefined; await save();
        await sendToFrames(tabId,{type:"yunai:page:stop"});
        await sendToFrames(tabId,{type:"yunai:transfer:pick",payload:{id,kind:data.kind,label:card?.label}});
        await chrome.tabs.update(tabId,{active:true}); return;
      }
      if (action === "update") {
        const card = state.cards.find(c=>c.id === data.id); if (!card) throw new Error("字段已移除");
        card.value = fieldText(data.value); card.label = String(data.label || "字段").slice(0,80); state.preview = undefined;
      } else if (action === "remove") {
        state.cards = state.cards.filter(c=>c.id !== data.id); state.preview = undefined;
      } else if (action === "clear") {
        if (state.pending) await sendToFrames(state.pending.tabId,{type:"yunai:transfer:stopPick"});
        await chrome.storage.session.set({[TRANSFER_KEY]:emptyTransfer()}); return;
      } else if (action === "preview") {
        state.preview = undefined; await save();
        const destination = validateDestinations(state.cards), id = crypto.randomUUID();
        const rows = await send(destination,"prepare",{id,rows:state.cards.map(c=>({label:c.label,target:c.destination!.target,value:c.value,expected:c.before ?? ""}))});
        state.preview = {id,destination,rows}; state.status = "请逐项核对回填前后的值，确认后才会写入页面";
      } else if (action === "apply") {
        const preview = state.preview; if (!preview || preview.id !== data.id) throw new Error("请先预览本次回填");
        const previousBefores = state.cards.map(c => c.before);
        await send(preview.destination,"applyPage",{id:preview.id});
        state.preview = undefined; state.undo = undefined;
        state.undo = {id:preview.id,destination:preview.destination,beforeValues:previousBefores}; state.status = "已回填，请在业务页面核对后自行提交";
        state.cards.forEach((c,i)=>{c.before = preview.rows[i].after;});
      } else if (action === "undo") {
        if (!state.undo) throw new Error("没有可撤回的回填");
        const beforeValues = state.undo.beforeValues;
        await send(state.undo.destination,"undoPage",{id:state.undo.id}); state.undo = undefined; state.preview = undefined;
        state.cards.forEach((c,i)=>{c.before = beforeValues?.[i] ?? "";}); state.status = "已撤回上次回填，保留已绑定的目标字段；可修改来源值后重新预览。";
      } else if (action === "saveMapping") {
        if (mappings.length >= 20) throw new Error("最多保存 20 组映射");
        mappings.push(mappingFromCards(String(data.name || ""),state.cards)); await chrome.storage.local.set({[MAPPINGS_KEY]:mappings});
      } else if (action === "removeMapping") {
        await chrome.storage.local.set({[MAPPINGS_KEY]:mappings.filter(m=>m.id !== data.id)});
      } else if (action === "loadMapping") {
        const mapping = mappings.find(m=>m.id === data.id); if (!mapping) throw new Error("映射不存在");
        for (const tabId of new Set<number>([Number(data.sourceTab),Number(data.destinationTab)])) {
          const tab = await chrome.tabs.get(tabId); await allowedPage(tab.url || ""); await ensurePageTools(tabId);
        }
        const cards = [];
        for (const row of mapping.rows) {
          const source = await mappingLocation(Number(data.sourceTab),row.source), destination = await mappingLocation(Number(data.destinationTab),row.destination);
          const from = await send(source,"read",{target:source.target}), to = await send(destination,"read",{target:destination.target,destination:true});
          cards.push({id:crypto.randomUUID(),label:row.label,value:fieldText(from.value),source,destination,before:to.value});
        }
        state.cards = cards; state.preview = undefined; state.pending = undefined; state.status = "已按映射重新读取来源，请核对本次值并预览";
      } else throw new Error("未知字段操作");
      await save();
    };
    const pending = queue.catch(()=>undefined).then(run); queue = pending;
    void pending.then(result=>reply({ok:true,result})).catch(error=>reply({ok:false,error:String(error.message || error)})); return true;
  });
}
