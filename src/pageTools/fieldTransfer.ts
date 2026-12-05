import { isDomainExcluded, readExcludedDomains } from "../shared/domainExclusion";
import { describeTarget, resolveTarget } from "../shared/domTargets";
import { applyTransfer, prepareTransfer, readField, transferSummary, undoTransfer, type PreparedTransfer } from "../shared/formTransfer";
import { cancelPicker, pickElement } from "./picker";
export function initializeFieldTransfer(): void {
  let pending: {id:string;page:string;at:number;plan:PreparedTransfer}|undefined;
  let undo: {id:string;page:string;plan:PreparedTransfer}|undefined;
  chrome.runtime.onMessage.addListener((message, _sender, reply) => {
    if (!["yunai:transfer:pick", "yunai:transfer:stopPick", "yunai:transfer:read", "yunai:transfer:prepare", "yunai:transfer:applyPage", "yunai:transfer:undoPage"].includes(message?.type)) return false;
    void (async () => {
      if (isDomainExcluded(location.hostname, await readExcludedDomains())) throw new Error("站点已排除");
      const data = message.payload || {};
      if (message.type === "yunai:transfer:stopPick") { cancelPicker(); return; }
      if (message.type === "yunai:transfer:pick") {
        const destination = data.kind === "destination";
        const choose = (instruction: string) => pickElement(instruction, element => {
          try {
            const field = readField(element, destination), target = describeTarget(element);
            void chrome.runtime.sendMessage({type:"yunai:transfer:picked",payload:{id:data.id,field,target}}).then(result=>{
              if (!result?.ok) choose(result?.error || "选取失败，请重试");
            });
          } catch (error) { choose((error as Error).message); }
        },()=>void chrome.runtime.sendMessage({type:"yunai:transfer:cancelPick",payload:{id:data.id}}));
        choose(destination ? `点击「${String(data.label || "来源字段").slice(0,80)}」要填入的目标字段` : "点击来源文本或字段；只收集当前选择，不自动扫描表单"); return;
      }
      if (message.type === "yunai:transfer:read") return readField(resolveTarget(data.target),Boolean(data.destination));
      if (message.type === "yunai:transfer:prepare") {
        pending = undefined;
        const plan = prepareTransfer(data.rows); pending = {id:data.id,plan,page:location.href,at:Date.now()};
        return transferSummary(plan);
      }
      if (message.type === "yunai:transfer:applyPage") {
        const prepared = pending; pending = undefined;
        if (!prepared || prepared.id !== data.id || prepared.page !== location.href || Date.now()-prepared.at > 600000) throw new Error("预览已失效，请重新预览。");
        undo = undefined; applyTransfer(prepared.plan); undo = prepared; return;
      }
      if (!undo || undo.id !== data.id || undo.page !== location.href) throw new Error("撤回记录已失效，请核对原页面。");
      undoTransfer(undo.plan); undo = undefined;
    })().then(result=>reply({ok:true,result})).catch(error=>reply({ok:false,error:String(error.message || error)}));
    return true;
  });
}
