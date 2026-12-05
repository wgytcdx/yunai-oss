export const INCIDENT_KEY = "yunaiIncidentSession";
export const INCIDENT_ALARM = "yunai:incident:stop";
export interface IncidentEvent { id: string; at: number; kind: "action"|"error"|"network"|"navigation"|"screenshot"; text: string; url?: string; image?: string; }
export interface IncidentRecord {
  id: string; tabId: number; page: string; title: string; startedAt: number; stoppedAt?: number;
  active: boolean; networkEnabled: boolean; status: string; events: IncidentEvent[];
}
export function cleanUrl(raw: string): string {
  try { const url=new URL(raw); if(!["http:","https:"].includes(url.protocol))return "";
    url.username="";url.password="";url.search="";url.hash="";return url.href; }catch{return "";}
}
export function redactDiagnostic(value: string): string {
  return value.replace(/Bearer\s+[A-Za-z0-9._~+\/-]+/gi,"Bearer [已隐藏]")
    .replace(/((?:password|passwd|token|secret|api[_-]?key|authorization|cookie)\s*["']?\s*[:=]\s*["']?)[^\s"',;]+/gi,"$1[已隐藏]")
    .replace(/https?:\/\/[^\s<>"]+/g,match=>cleanUrl(match)).slice(0,3000);
}
export function appendIncidentEvent(record: IncidentRecord,event: Omit<IncidentEvent,"id">): void {
  if(!record.active || record.events.length>=200)return;
  if(event.image && (record.events.filter(e=>e.image).length>=3 || event.image.length>1400000)) throw new Error("最多保存 3 张截图，每张不超过约 1MB");
  record.events.push({...event,id:crypto.randomUUID(),text:redactDiagnostic(event.text),
    url:event.url?cleanUrl(event.url):undefined,image:event.image});
}
export function incidentMarkdown(record: IncidentRecord,expected: string,actual: string,selected: Set<string>): string {
  const lines=["# 故障现场报告","", "页面："+record.title, "地址："+cleanUrl(record.page),
    "开始："+new Date(record.startedAt).toISOString(),"","## 预期表现",expected,"","## 实际表现",actual,"","## 操作与异常时间线"];
  for(const event of record.events.filter(e=>selected.has(e.id))){
    lines.push("- "+new Date(event.at).toISOString()+" ["+event.kind+"] "+event.text+(event.url?" · "+event.url:"")+(event.image?"（截图见 HTML 报告）":""));
  }
  lines.push("","网络仅包含失败请求元数据；不含请求/响应正文、Cookie 或认证头。页面日志与截图仍须人工核对后分享。");
  return lines.join("\n");
}
export function incidentHtml(record: IncidentRecord,expected: string,actual: string,selected: Set<string>): string {
  const esc=(s:string)=>s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
  const images=record.events.filter(e=>selected.has(e.id)&&e.image&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(e.image))
    .map(e=>'<figure><figcaption>'+esc(e.text)+'</figcaption><img style="max-width:100%" src="'+e.image+'"/></figure>').join("");
  return '<!doctype html><meta charset="UTF-8"><title>故障现场报告</title><style>body{max-width:1000px;margin:32px auto;font:15px/1.7 system-ui}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style><pre>'+esc(incidentMarkdown(record,expected,actual,selected))+'</pre>'+images;
}
