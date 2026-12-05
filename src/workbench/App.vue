<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from "vue";
import HelpPanel from "./HelpPanel.vue";
import TransferPanel from "./TransferPanel.vue";
import InlinePanel from "./InlinePanel.vue";
import IncidentPanel from "./IncidentPanel.vue";
import IntranetPanel from "./IntranetPanel.vue";
import { countIntranetFeatures } from "../shared/intranet/featureCatalog";
import { PAGE_TOOL_ENTRIES, pageToolBadge, pageToolFromSearch } from "../shared/pageToolNavigation";
import { DEFAULT_APPEARANCE, normalizeAppearance, readAppearanceFromStorage, THEME_MODE_OPTIONS, THEME_STYLE_OPTIONS, updateAppearanceInStorage } from "../shared/theme";
import type { AppearanceConfig, ThemeMode, ThemeStyle } from "../shared/types";
const activeTool = ref(pageToolFromSearch(window.location.search));
const appearance = ref<AppearanceConfig>({ ...DEFAULT_APPEARANCE });
async function setWorkbenchStyle(style: ThemeStyle) { appearance.value = await updateAppearanceInStorage({ style }); }
async function setWorkbenchMode(mode: ThemeMode) { appearance.value = await updateAppearanceInStorage({ mode }); }
import { DRAFT_KEY, TOOLS_KEY, type MonitorDraft, type PageMonitor, type PageNotice } from "../shared/pageTools";
const monitors = ref<PageMonitor[]>([]), notices = ref<PageNotice[]>([]), draft = ref<MonitorDraft>();
const tabs = ref<Array<{id: number; title: string; url: string}>>([]);
const tabId = ref(0), mode = ref("live"), name = ref(""), identity = ref(""), interval = ref(5);
const ready = ref(false);
const busy = ref(false), error = ref(""), feedback = ref(""), help = ref(false), reviewed = ref(false);
const hasApi = typeof chrome !== "undefined" && !!chrome.runtime?.sendMessage;
const selectedTab = computed(() => tabs.value.find(t => t.id === tabId.value));
async function call(action: string, payload: unknown = {}) {
  if (!hasApi) throw new Error("请在已加载的芋艿扩展中使用网页工具。");
  const result = await chrome.runtime.sendMessage({ type: "yunai:tools:" + action, payload });
  if (!result?.ok) throw new Error(result?.error || "操作失败");
  return result.result;
}
async function refresh() {
  if (!hasApi) return;
  const state = await call("state"); monitors.value = state.monitors; notices.value = state.notices; draft.value = state.draft;
  tabs.value = await call("tabs");
  if (!tabId.value && tabs.value.length) tabId.value = tabs.value[0].id;
}
async function act(action: string, payload: unknown = {}, success = "") {
  if (action === "delete" && !window.confirm("删除此关注及其监控规则？")) return;
  if (busy.value) return; busy.value = true; error.value = ""; feedback.value = "";
  try { await call(action, payload); await refresh(); feedback.value = success; }
  catch (cause) { error.value = cause instanceof Error ? cause.message : String(cause); }
  finally { busy.value = false; }
}
async function notifications() {
  try { feedback.value = await chrome.permissions.request({ permissions: ["notifications"] }) ? "已开启系统提醒" : "未开启系统提醒，变化仍保存在下方消息列表"; }
  catch { error.value = "请在扩展中开启通知"; }
}
const changed = (changes: Record<string, chrome.storage.StorageChange>) => {
  if (changes.yunaiSettings) appearance.value = normalizeAppearance((changes.yunaiSettings.newValue as { appearance?: Partial<AppearanceConfig> } | undefined)?.appearance);
  if (changes[TOOLS_KEY] || changes[DRAFT_KEY]) void refresh().catch(() => undefined);
};
const refreshTabsOnFocus = () => { if (hasApi) void call("tabs").then(list => { tabs.value = list; if (!tabId.value && list.length) tabId.value = list[0].id; }).catch(() => undefined); };
function selectTool(id: typeof activeTool.value) {
  activeTool.value = id;
  const url = new URL(window.location.href);
  url.searchParams.set("tool", id);
  window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
}
onMounted(() => { void readAppearanceFromStorage().then(val => { appearance.value = val; }); void refresh().catch(cause => error.value = String(cause)).finally(() => ready.value = true); if (hasApi) { chrome.storage.onChanged.addListener(changed); window.addEventListener("focus", refreshTabsOnFocus); } });
onBeforeUnmount(() => { if (hasApi) { chrome.storage.onChanged.removeListener(changed); window.removeEventListener("focus", refreshTabsOnFocus); } });
const date = (value?: number) => value ? new Date(value).toLocaleString("zh-CN") : "尚未检查";
</script>
<template>
  <main class="tools-shell">
  <header class="tools-header">
    <div><a class="tools-back-link" href="options.html#page-tools">返回芋艿设置</a><p class="eyebrow">芋艿 · 智能网页工作台</p>
      <h1>网页工具</h1>
    </div>
    <div class="tools-header-actions">
      <div class="yunai-seg" role="group" aria-label="主题模板">
        <button v-for="item in THEME_STYLE_OPTIONS" :key="item.id" type="button" :class="{ 'is-active': appearance.style === item.id }" :aria-pressed="appearance.style === item.id" @click="setWorkbenchStyle(item.id)">{{ item.label }}</button>
      </div>
      <div class="yunai-mode-switch" role="radiogroup" aria-label="深色模式">
        <button v-for="item in THEME_MODE_OPTIONS" :key="item.id" type="button" role="radio" :class="{ 'is-active': appearance.mode === item.id }" :aria-checked="appearance.mode === item.id" @click="setWorkbenchMode(item.id)"><span class="yunai-mode-dot" aria-hidden="true"></span>{{ item.label }}</button>
      </div>
      <button @click="help = !help" :aria-expanded="help" aria-controls="tool-help">? 使用指引</button>
    </div>
  </header>
  <nav class="tools-tabs" aria-label="工具分类">
    <button v-for="tool in PAGE_TOOL_ENTRIES" :key="tool.id" :aria-current="activeTool===tool.id?'page':undefined" @click="selectTool(tool.id)"><span v-if="pageToolBadge(tool.id)" class="tab-badge">{{ pageToolBadge(tool.id) }}</span><span>{{ tool.title }}</span></button>
  </nav>
  <aside v-if="help && activeTool!=='monitor' && activeTool!=='intranet'" id="tool-help" class="guide">
    <h2>网页工具使用指引</h2><p>站点小问号：标注位置后填写说明，用户在原页面点击问号查看。故障现场：开始记录、复现、停止，再筛选导出。页内改写：选取输入框、预览建议、决定采纳。字段搬运：收集来源、指定目标、核对后回填。</p><p>每个工具都提供对应步骤提示。复杂富文本和内网站点特有控件需要专项适配。</p>
  </aside>
  <aside v-if="help && activeTool==='intranet'" id="tool-help" class="guide">
    <h2>能力增强说明</h2><p>{{ countIntranetFeatures() }} 项能力按「AI 服务与提示词、对话与历史、设置与体验、页面与内容、诊断与运维」五类分组。点击任意卡片可查看功能说明与使用场景，并在本地示例中查看输入输出。</p><p>演示只在本地执行，不读取当前页面、不发送到服务，也不修改实际配置。每个模块明确标注已接入、部分接入或仅本地演示。</p>
  </aside>
  <HelpPanel v-if="activeTool==='help'"/>
  <TransferPanel v-if="activeTool==='transfer'"/>
  <InlinePanel v-if="activeTool==='inline'"/>
  <IncidentPanel v-if="activeTool==='incident'"/>
  <IntranetPanel v-if="activeTool==='intranet'"/>
  <template v-if="activeTool==='monitor'">
    <aside v-if="help" id="tool-help" class="guide">
      <h2>三步关注网页变化</h2>
      <ol>
        <li>打开业务入口，选择“当前页”或“演示后后台检查”。</li>
        <li>演示打开路径后，点击页面中的状态、正文或批注区域。</li>
        <li>核对步骤和对象标识，保存关注。先点“立即检查”验证路径。</li>
      </ol><p>科技管理平台：从能直接打开的入口开始演示，不刷新内部 tab。WPS：请展开需要关注的批注并标注可读取区域；画布内容或未加载批注不能当作已监控。</p><p>后台模式创建不抢焦点的检查标签页，检查结束自动关闭。支持同站点打开、切换和查询；不回放业务提交、密码、跨窗口流程。浏览器关闭或休眠时不能即时检查。</p>
    </aside>
    <p v-if="!hasApi" class="notice">界面预览 · 实际选择、录制和提醒需要在 Chrome 扩展中运行。</p>
    <p v-if="error" role="alert" class="error">{{ error }}</p><p v-if="feedback" role="status" class="notice">{{ feedback }}</p>
    <section class="card">
      <div class="section-title">
        <h2>新建关注</h2>
        <button @click="notifications">开启系统提醒</button>
      </div>
      <div class="form-grid">
        <label>选择已打开的页面<select v-model="tabId"><option :value="0">请选择业务页面</option><option v-for="tab in tabs" :key="tab.id" :value="tab.id">{{ tab.title || tab.url }}</option></select>
        </label>
        <label>检查方式<select v-model="mode"><option value="live">当前页实时关注（保持页面打开）</option><option value="replay">演示后后台检查（适合 OA 内部标签页）</option></select>
        </label>
      </div>
      <p class="hint">{{ mode === "live" ? "文字或批注区域稳定变化后提醒；定时检查用于发现失效状态。" : "先回到可直接打开的入口，再开始演示。工具会记录你的导航与查询步骤。" }}</p>
      <button class="primary" :disabled="busy || !selectedTab || !hasApi" @click="reviewed = false; act('begin', { tabId, mode })">{{ mode === "live" ? "去页面选取区域" : "开始演示打开路径" }}</button>
      <div v-if="draft" class="draft">
        <h3>{{ draft.recording ? "正在演示，请在业务页面完成后选取区域" : "核对关注内容" }}</h3>
        <p>入口：{{ draft.entryUrl }}</p>
        <ol v-if="draft.steps.length">
          <li v-for="(step, index) in draft.steps" :key="index">{{ step.kind === "click" ? "点击" : "输入" }} · {{ step.target.label || step.target.selector }}<span v-if="step.value">：{{ step.value }}</span>
          </li>
        </ol>
        <template v-if="draft.target"><pre>{{ draft.baseline }}</pre>
          <div class="form-grid">
            <label>关注名称<input v-model="name" maxlength="80" placeholder="例如：项目 A 审批进度"/>
          </label>
          <label>对象校验文字<input v-model="identity" placeholder="流程编号或文档唯一标题"/>
        </label>
        <label>检查间隔（分钟）<input v-model.number="interval" type="number" min="1" max="1440"/>
      </label>
    </div>
    <label class="check"><input v-model="reviewed" type="checkbox"/>已核对关注区域和演示步骤，后台只执行打开与查询</label>
    <button class="primary" :disabled="busy || !reviewed" @click="act('save', { name, identity, interval }, '已保存，建议立即检查一次')">保存关注</button>
  </template>
</div>
</section>
<section class="card">
  <h2>我的关注 <small>{{ monitors.length }}</small>
</h2><p v-if="!ready" role="status">正在读取关注项…</p><p v-else-if="!monitors.length && !error" class="empty">还没有关注项。先选择一个页面，标注需要关注的区域。</p>
<article v-for="monitor in monitors" :key="monitor.id" class="list-item">
  <div>
    <h3>{{ monitor.name }} <span class="badge">{{ monitor.mode === "live" ? "当前页" : "后台回放" }}</span>
  </h3><p :class="monitor.enabled ? 'hint' : 'warning'">{{ monitor.status }}</p><small>最后检查 {{ date(monitor.lastCheckAt) }} · 最近变化 {{ date(monitor.lastChangeAt) }}</small>
</div>
<div class="actions">
  <button :disabled="busy || !monitor.enabled || !!monitor.runToken" @click="act('check', { id: monitor.id })">立即检查</button>
  <button :disabled="busy" @click="act('toggle', { id: monitor.id })">{{ monitor.enabled ? "暂停" : "恢复" }}</button>
  <button v-if="monitor.mode === 'live' && !monitor.enabled" :disabled="busy || !tabId" @click="act('bind', { id: monitor.id, tabId }, '已绑定所选页面，可恢复关注')">绑定所选页面</button>
  <button class="danger-action" :disabled="busy" @click="act('delete', { id: monitor.id })">移除关注</button>
</div>
</article>
</section>
<section class="card">
  <div class="section-title">
    <h2>变化提醒</h2>
    <button @click="act('readNotices')">全部已读</button>
  </div><p v-if="!notices.length" class="empty">没有新变化。未发生变化时保持安静。</p>
  <article v-for="item in notices" :key="item.id" class="notice-item">
    <h3>{{ item.read ? "" : "● " }}{{ item.name }} <small>{{ date(item.at) }}</small>
  </h3>
  <div class="comparison">
    <div><small>变化前</small><pre>{{ item.before }}</pre>
    </div>
    <div><small>变化后</small><pre>{{ item.after }}</pre>
    </div>
  </div>
</article>
</section>
</template>
</main>
</template>
