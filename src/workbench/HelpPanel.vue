<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from "vue";
import { HELP_KEY, HELP_DRAFT_KEY, formatHelpPackage, parseHelpPackage, type SiteHelp, type HelpDraft } from "../shared/siteHelp";
import { request, downloadText, hasExtension } from "./client";
const entries = ref<SiteHelp[]>([]), draft = ref<HelpDraft>(), tabs = ref<Array<{id:number;title:string;url:string}>>([]);
const tabId = ref(0), managing = ref(false), error = ref(""), feedback = ref(""), busy = ref(false);
const title = ref(""), body = ref(""), author = ref(""), version = ref("1"), scope = ref<"page"|"site">("page"), noteSource = ref<"organization"|"personal">("organization"), editing = ref<SiteHelp>();
const pending = ref<SiteHelp[]>([]), importText = ref("");
const hostname = (url: string) => new URL(url).hostname;
async function load() {
  if(!hasExtension) return;
  const result = await request("help","state"); entries.value=result.entries; draft.value=result.draft;
  tabs.value = await request("tools","tabs"); if(!tabId.value && tabs.value.length) tabId.value=tabs.value[0].id;
}
async function act(action: string,payload: unknown={}) {
  if(busy.value)return; busy.value=true;error.value="";feedback.value="";
  try { const result = await request("help",action,payload); await load(); return result; }
  catch(cause){error.value=cause instanceof Error?cause.message:String(cause);return undefined;}
  finally{busy.value=false;}
}
async function save(){
  const target=editing.value?.target || draft.value?.target, page=editing.value?.page || draft.value?.page;
  if(!target || !page){error.value="请先去页面标注位置";return;}
  await act("save",{entry:{id:editing.value?.id||crypto.randomUUID(),target,page,title:title.value,body:body.value,
    author:author.value,version:version.value,scope:scope.value,source:noteSource.value,updatedAt:Date.now(),enabled:true}});
  if(!error.value){feedback.value="说明已保存，回到页面即可看到小问号";editing.value=undefined;title.value=body.value="";}
}
function edit(item: SiteHelp){editing.value=item;title.value=item.title;body.value=item.body;author.value=item.author;version.value=item.version;scope.value=item.scope;noteSource.value=item.source==="personal"?"personal":"organization";managing.value=true;}
async function readFile(event: Event){
  error.value="";pending.value=[];importText.value="";
  const input=event.target as HTMLInputElement,file=input.files?.[0];if(!file)return;
  try{importText.value=await file.text();pending.value=parseHelpPackage(importText.value);}catch(cause){error.value=String(cause);}
  input.value="";
}
async function importPackage(){await act("import",{text:importText.value});if(!error.value){pending.value=[];importText.value="";feedback.value="已导入，原个人说明保留";}}
async function preview(){const result=await act("preview",{tabId:tabId.value});if(result)feedback.value="当前页面显示 "+result.matched+" 个问号；未定位："+(result.missing.join("、")||"无");}
const changed=(changes: Record<string,chrome.storage.StorageChange>)=>{if(changes[HELP_KEY]||changes[HELP_DRAFT_KEY])void load();};
onMounted(()=>{void load().catch(cause=>error.value=String(cause));if(hasExtension)chrome.storage.onChanged.addListener(changed);});
onBeforeUnmount(()=>{if(hasExtension)chrome.storage.onChanged.removeListener(changed);});
</script>
<template>
  <section class="card">
    <div class="section-title">
      <h2>站点小问号</h2>
      <button @click="managing=!managing">{{ managing ? "返回使用者视图" : "维护站点说明" }}</button>
    </div>
    <p class="hint">在按钮、字段或段落旁显示简短说明。使用者点击问号即可查看，页面业务代码无需修改。</p>
    <details class="inline-guide"><summary>? 如何维护和分发</summary>
      <ol>
        <li>管理员选择页面，点击“标注位置”，再点需要解释的字段或按钮。</li>
        <li>填写说明、署名和版本，保存后在原页面预览。</li>
        <li>导出配置包，其他使用者导入并核对站点后启用。</li>
      </ol><p>说明包支持导出为 JSON 文件分发给团队，导入后在本地浏览器生效。</p>
    </details>
    <p v-if="error" role="alert" class="error">{{ error }}</p><p v-if="feedback" role="status" class="notice">{{ feedback }}</p>
    <label>导入管理员配置包<input type="file" accept=".json,application/json" @change="readFile"/>
  </label>
  <div v-if="pending.length" class="draft">
    <h3>导入预览 · {{ pending.length }} 条说明</h3><ul>
    <li v-for="item in pending" :key="item.id">{{ item.title }} · {{ hostname(item.page) }} · {{ item.author }} · v{{ item.version }}</li></ul><p class="hint">同 ID 的组织说明会更新，个人说明不会被覆盖。请核对发布人和站点。</p>
      <button class="primary" :disabled="busy" @click="importPackage">确认导入这些说明</button>
      <button @click="pending=[];importText=''">取消</button>
    </div>
  </section>
  <section v-if="managing" class="card">
    <h2>{{ editing ? "编辑说明" : "创建站点说明" }}</h2>
    <div class="form-grid">
      <label>选择页面<select v-model="tabId"><option :value="0">请选择</option><option v-for="tab in tabs" :key="tab.id" :value="tab.id">{{ tab.title || tab.url }}</option></select>
      </label>
      <div class="actions">
        <button :disabled="busy||!tabId" @click="editing=undefined;act('begin',{tabId})">去页面标注位置</button>
        <button :disabled="busy||!tabId" @click="preview">检查问号定位</button>
      </div>
    </div>
    <p class="hint">已标注：{{ editing?.target.label || draft?.target?.label || "尚未选择" }}</p>
    <div class="form-grid">
      <label>简短标题<input v-model="title" maxlength="80" placeholder="例如：项目编号怎么填"/>
    </label>
    <label>适用范围<select v-model="scope"><option value="page">仅此页面（含查询条件/内部路由）</option><option value="site">整个站点的同一控件</option></select>
    </label>
    <label>维护人<input v-model="author" maxlength="80" placeholder="团队或管理员名称"/>
  </label>
  <label>说明版本<input v-model="version" maxlength="40"/>
</label>
  <label>说明归属<select v-model="noteSource"><option value="organization">团队说明（允许导入包更新）</option><option value="personal">个人说明（导入时不覆盖）</option></select>
</label>
</div>
<label class="spaced">说明正文<textarea v-model="body" maxlength="4000" placeholder="先用一句话说明，再补必要示例。支持换行，按纯文本显示。"></textarea>
</label>
<div class="actions">
  <button v-if="editing" @click="editing=undefined;title=body=''">取消编辑</button>
  <button class="primary" :disabled="busy||!hasExtension" @click="save">保存并显示问号</button>
</div>
</section>
<section class="card">
  <div class="section-title">
    <h2>已安装说明 <small>{{ entries.length }}</small>
  </h2>
  <button v-if="managing" :disabled="!entries.length" @click="downloadText('芋艿-站点说明.json',formatHelpPackage(entries))">导出配置包</button>
</div>
<p v-if="!entries.length" class="empty">尚无说明。可导入管理员配置包，或进入维护视图创建。</p>
<article v-for="item in entries" :key="item.id" class="list-item">
  <div>
    <h3>{{ item.title }} <span class="badge">{{ item.enabled?"显示中":"已隐藏" }}</span>
  </h3><p class="hint">{{ item.author || "未署名" }} · v{{ item.version }} · {{ hostname(item.page) }}</p><p>{{ item.body }}</p>
</div>
<div class="actions">
  <button :disabled="busy" @click="act('toggle',{id:item.id})">{{ item.enabled?"隐藏":"显示" }}</button>
  <button v-if="managing" @click="edit(item)">编辑</button>
  <button v-if="managing" :disabled="busy" @click="act('delete',{id:item.id})">移除</button>
</div>
</article>
</section>
</template>
