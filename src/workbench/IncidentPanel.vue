<script setup lang="ts">
import {onMounted,onBeforeUnmount,ref,computed} from "vue";
import {INCIDENT_KEY,incidentHtml,incidentMarkdown,type IncidentRecord} from "../shared/incident";
import {request,downloadText,hasExtension} from "./client";
const record=ref<IncidentRecord>(),tabs=ref<Array<{id:number;title:string;url:string}>>([]),tabId=ref(0);
const network=ref(false),error=ref(""),busy=ref(false),reviewed=ref(false),expected=ref(""),actual=ref("");
const selected=ref(new Set<string>());let seen=new Set<string>(),recordId="";
const transcript=computed(()=>record.value?incidentMarkdown(record.value,expected.value,actual.value,selected.value):"");
async function load(){
  if(!hasExtension)return;
  const value=await request<IncidentRecord|undefined>("incident","state");
  if(value?.id!==recordId){seen=new Set();selected.value=new Set();recordId=value?.id||"";reviewed.value=false;}
  for(const item of value?.events||[])if(!seen.has(item.id)){selected.value.add(item.id);seen.add(item.id);}
  record.value=value;tabs.value=await request("tools","tabs");if(!tabId.value&&tabs.value.length)tabId.value=tabs.value[0].id;
}
async function act(action:string,payload:unknown={}){
  if (action === "clear" && !window.confirm("清空本次故障记录？")) return;
  if(busy.value)return;busy.value=true;error.value="";
  try{await request("incident",action,payload);await load();}catch(cause){error.value=cause instanceof Error?cause.message:String(cause);}finally{busy.value=false;}
}
async function begin(){
  if(network.value){try{if(!await chrome.permissions.request({permissions:["webRequest"]})){error.value="未开启失败请求采集，可取消勾选后记录操作与前端异常。";return;}}catch{error.value="当前环境不支持请求采集";return;}}
  await act("begin",{tabId:tabId.value,network:network.value});
}
function toggle(id:string){const next=new Set(selected.value);if(next.has(id))next.delete(id);else next.add(id);selected.value=next;reviewed.value=false;}
const changed=(changes:Record<string,chrome.storage.StorageChange>)=>{if(changes[INCIDENT_KEY])void load();};
onMounted(()=>{void load().catch(cause=>error.value=String(cause));if(hasExtension)chrome.storage.onChanged.addListener(changed);});
onBeforeUnmount(()=>{if(hasExtension)chrome.storage.onChanged.removeListener(changed);});
</script>
<template>
  <section class="card">
    <h2>故障现场采集</h2>
    <div class="step-pills" aria-label="采集步骤">
      <span><b>1</b>开始记录</span><i aria-hidden="true">→</i><span><b>2</b>在页面复现</span><i aria-hidden="true">→</i><span><b>3</b>停止记录</span><i aria-hidden="true">→</i><span><b>4</b>核对并导出</span>
    </div>
    <p class="hint">记录仅保存在当前浏览器会话，不会自动发送给任何平台。</p>
    <details class="inline-guide"><summary>? 记录什么、怎样截图</summary><p>记录控件点击、字段发生修改（不含输入值）、开始记录后的页面异常和 console.error。可选记录失败请求的方法、地址和状态；不读取请求/响应正文或认证头。截图需在记录页底部工具条手动点击，导出前可取消选择。</p><p>最多记录 15 分钟、200 条事件和 3 张截图；保存在当前浏览器会话，关闭浏览器前请导出。打开其他站点会停止。日志与截图可能包含业务内容，请人工核对。未加载的跨站点框架不保证采集。</p>
    </details>
    <p v-if="error" class="error" role="alert">{{error}}</p>
    <label>记录页面<select v-model="tabId" :disabled="!!record?.active"><option :value="0">请选择</option><option v-for="tab in tabs" :value="tab.id" :key="tab.id">{{tab.title || tab.url}}</option></select>
    </label>
    <label class="check"><input type="checkbox" v-model="network" :disabled="!!record?.active"/>同时记录失败请求摘要（首次需要权限）</label>
    <div class="actions">
      <button v-if="record?.active" :disabled="busy" @click="act('end')">停止并预览</button>
      <button v-else class="primary" :disabled="busy||!tabId||!hasExtension" @click="begin">开始记录</button>
    </div>
  </section>
  <section v-if="record" class="card">
    <div class="section-title">
      <h2>{{record.status}}</h2><span class="badge">{{record.events.length}} / 200 条</span>
    </div>
    <p class="hint">{{record.title}} · {{new Date(record.startedAt).toLocaleString('zh-CN')}}</p>
    <p v-if="!record.events.length" class="empty">请切到记录页面复现问题，操作与异常将出现在这里。</p>
    <article v-for="event in record.events" :key="event.id" class="capture-event">
      <label class="check"><input type="checkbox" :checked="selected.has(event.id)" @change="toggle(event.id)"/><span><small>{{new Date(event.at).toLocaleTimeString('zh-CN')}} · {{event.kind}}</small><br/>{{event.text}}<br/><small>{{event.url}}</small></span>
      </label><img v-if="event.image" :src="event.image" alt="用户手动截取的故障现场" class="capture-image"/>
    </article>
    <div class="form-grid">
      <label>预期表现<textarea v-model="expected" placeholder="原本应该发生什么" @input="reviewed=false"/>
    </label>
    <label>实际表现<textarea v-model="actual" placeholder="实际发生了什么" @input="reviewed=false"/>
  </label>
</div>
<details class="inline-guide"><summary>查看报告文本预览</summary><pre>{{transcript}}</pre>
</details>
<label class="check"><input type="checkbox" v-model="reviewed" :disabled="record.active"/>我已核对选中的记录和截图，可用于导出</label>
<div class="actions">
  <button class="danger-action" :disabled="busy||record.active" @click="act('clear')">清空本次记录</button>
  <button :disabled="record.active||!reviewed" @click="downloadText('故障现场报告.md',transcript,'text/markdown')">导出 Markdown</button>
  <button class="primary" :disabled="record.active||!reviewed" @click="downloadText('故障现场报告.html',incidentHtml(record,expected,actual,selected),'text/html')">导出含截图报告</button>
</div>
</section>
</template>
