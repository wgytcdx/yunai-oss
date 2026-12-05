<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { emptyTransfer, MAPPINGS_KEY, TRANSFER_KEY, type FieldMapping, type TransferState } from "../shared/fieldTransfer";
import { hasExtension, request } from "./client";
const state = ref<TransferState>(emptyTransfer()), mappings = ref<FieldMapping[]>([]), tabs = ref<Array<{id:number;title:string;url:string}>>([]);
const sourceTab = ref(0), destinationTab = ref(0), error = ref(""), busy = ref(false), reviewed = ref(false), mappingName = ref("");
const editing = ref(""), label = ref(""), value = ref("");
async function refresh() {
  if (!hasExtension) return;
  const result = await request("transfer","state"); state.value = result.state; mappings.value = result.mappings;
  tabs.value = await request("tools","tabs"); sourceTab.value ||= tabs.value[0]?.id || 0; destinationTab.value ||= tabs.value[1]?.id || tabs.value[0]?.id || 0;
}
async function act(action: string, payload: object = {}) {
  if (action === "clear" && !window.confirm("清空本次收集的所有字段？")) return;
  if (action === "removeMapping" && !window.confirm("删除已保存的字段映射？")) return;
  busy.value = true; error.value = ""; reviewed.value = false;
  try { await request("transfer",action,payload); await refresh(); } catch (cause) { error.value = String((cause as Error).message); await refresh().catch(()=>undefined); } finally { busy.value = false; }
}
const changed = (changes: Record<string,chrome.storage.StorageChange>)=>{if(changes[TRANSFER_KEY] || changes[MAPPINGS_KEY]){reviewed.value=false;void refresh().catch(()=>undefined);}};
const refreshOnFocus = ()=>{void refresh().catch(()=>undefined);};
onMounted(()=>{void refresh().catch(cause=>error.value=String(cause));if(hasExtension){chrome.storage.onChanged.addListener(changed);window.addEventListener("focus",refreshOnFocus);}});
onBeforeUnmount(()=>{if(hasExtension){chrome.storage.onChanged.removeListener(changed);window.removeEventListener("focus",refreshOnFocus);}});
</script>
<template>
  <section class="card">
    <h2>跨系统字段搬运</h2>
    <div class="step-pills" aria-label="操作步骤">
      <span><b>1</b>收集来源</span><i aria-hidden="true">→</i><span><b>2</b>指定目标</span><i aria-hidden="true">→</i><span><b>3</b>核对并回填</span>
    </div>
    <details class="inline-guide"><summary>第一次使用？查看操作说明</summary><p>先在来源页点击一个字段，返回这里核对名称与值，再点“指定目标”选择业务表单里的对应输入框。重复几次即可组成一组映射。工具不会提交表单，也不会把这些字段发给 AI。</p><p>支持文本框、单选下拉框和复选框。空值不覆盖；下拉选项必须唯一匹配；复选框用 是/否。一次最多 20 个字段，目标需在同一个页面区域内。</p>
    </details>
    <p v-if="error" role="alert" class="error">{{error}}</p><p role="status" class="notice">{{state.status}}</p>
    <div class="form-grid">
      <label>来源页面<select v-model="sourceTab"><option :value="0">请选择</option><option v-for="tab in tabs" :key="tab.id" :value="tab.id">{{tab.title || tab.url}}</option></select>
      </label>
      <label>目标页面<select v-model="destinationTab"><option :value="0">请选择</option><option v-for="tab in tabs" :key="tab.id" :value="tab.id">{{tab.title || tab.url}}</option></select>
      </label>
    </div>
    <div class="actions spaced">
      <button :disabled="!hasExtension || !sourceTab || busy || !!editing || state.cards.length>=20" @click="act('begin',{tabId:sourceTab,kind:'source'})">从来源页选取字段</button>
      <button class="danger-action" :disabled="busy || !state.cards.length" @click="editing=''; act('clear')">清空本次字段</button>
    </div>
    <p v-if="!state.cards.length" class="empty">尚未收集字段。只读取你主动选择的内容。</p>
    <article v-for="card in state.cards" :key="card.id" class="transfer-row">
      <div class="comparison">
        <div>
          <h3>{{card.label}} <span class="badge">来源</span>
        </h3><pre>{{card.value}}</pre><small>{{card.source.page}}</small>
      </div>
      <div>
        <h3>{{card.destination ? (card.destination.target.label || '目标字段') : '尚未指定目标'}}</h3><pre v-if="card.destination">当前值：{{card.before || '（空）'}}</pre><small v-if="card.destination">{{card.destination.page}}</small>
      </div>
    </div>
    <div class="actions">
      <button :disabled="busy || !!editing || !destinationTab" @click="act('begin',{tabId:destinationTab,kind:'destination',cardId:card.id})">{{card.destination?'重新指定目标':'指定目标'}}</button>
      <button :disabled="busy" @click="editing=card.id;label=card.label;value=card.value">编辑来源</button>
      <button :disabled="busy" @click="editing='';act('remove',{id:card.id})">移除</button>
    </div>
    <div v-if="editing===card.id" class="draft">
      <label>名称<input v-model="label" maxlength="80"/>
    </label>
    <label>本次使用的值<textarea v-model="value" maxlength="4000"/>
  </label>
  <button :disabled="busy" @click="act('update',{id:card.id,label,value}).then(()=>{if(!error)editing=''})">保存修改</button>
  <button @click="editing=''">取消编辑</button>
</div>
</article>
<button class="primary spaced" :disabled="busy || !!editing || !state.cards.length || state.cards.some(c=>!c.destination)" @click="act('preview')">核对并预览回填</button>
<section v-if="state.preview" class="guide">
  <h3>本次将修改以下字段</h3>
  <article v-for="(row,index) in state.preview.rows" :key="index"><strong>{{row.label}}</strong>
    <div class="comparison">
      <div><small>现有值</small><pre>{{row.before || '（空）'}}</pre>
      </div>
      <div><small>回填后</small><pre>{{row.after}}</pre>
      </div>
    </div>
  </article>
  <label class="check"><input type="checkbox" v-model="reviewed"/>已核对目标页面和每一项变化</label>
  <button class="primary" :disabled="!reviewed || busy || !!editing" @click="act('apply',{id:state.preview.id})">确认回填（不提交）</button>
</section>
<button v-if="state.undo" :disabled="busy" @click="act('undo')">撤回上次回填</button><p class="hint">字段值仅保存在浏览器会话中。撤回要求原字段没有后续修改；页面关闭、刷新或重建后需手动核对。</p>
</section>
<section class="card">
  <h2>常用字段映射</h2><p class="hint">只保存字段位置和名称，不保存本次业务值。下次重新读取来源，仍须预览确认。映射按保存时的页面地址匹配。</p>
  <div class="form-grid">
    <label>映射名称<input v-model="mappingName" maxlength="80" placeholder="例如：需求平台 → 科技管理平台"/>
  </label>
  <div class="actions">
    <button :disabled="busy || !mappingName.trim() || !state.cards.length || state.cards.some(c=>!c.destination)" @click="act('saveMapping',{name:mappingName})">保存当前映射</button>
  </div>
</div>
<article v-for="mapping in mappings" :key="mapping.id" class="list-item">
  <div>
    <h3>{{mapping.name}}</h3><small>{{mapping.rows.length}} 个字段</small>
  </div>
  <div class="actions">
    <button :disabled="busy || !!editing || !sourceTab || !destinationTab" @click="act('loadMapping',{id:mapping.id,sourceTab,destinationTab})">在所选页面重新读取</button>
    <button class="danger-action" :disabled="busy" @click="act('removeMapping',{id:mapping.id})">移除映射</button>
  </div>
</article>
</section>
</template>
