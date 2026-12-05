<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { hasExtension, request } from "./client";
const tabs = ref<Array<{id:number;title:string;url:string}>>([]), tabId = ref(0), error = ref(""), busy = ref(false);
async function refreshTabs() { if (!hasExtension) return; try { tabs.value = await request("tools", "tabs"); if (!tabs.value.some(t => t.id === tabId.value)) tabId.value = tabs.value[0]?.id || 0; } catch (cause) { error.value = String(cause); } }
onMounted(() => { void refreshTabs(); if (hasExtension) window.addEventListener("focus", refreshTabs); });
onBeforeUnmount(() => { if (hasExtension) window.removeEventListener("focus", refreshTabs); });
async function begin() { busy.value = true; error.value = ""; try { await request("inline", "begin", {tabId:tabId.value}); } catch (cause) { error.value = String(cause); } finally { busy.value = false; } }
</script>
<template><section class="card"><h2>在原页面完成改写</h2><p>适合填写需求描述、工单说明和工作汇报。修改建议先预览，由你决定采纳。</p><div class="guide"><ol><li>选择业务页面，点击需要改写的输入框。</li><li>选择整个字段或其中一段，生成建议，也可以直接编辑建议。</li><li>全部采纳或逐处勾选修改；回填后可撤回，最终提交仍由你完成。</li></ol></div>
<p v-if="error" role="alert" class="error">{{error}}</p><label>已打开的页面<select v-model="tabId"><option :value="0">请选择业务页面</option><option v-for="tab in tabs" :key="tab.id" :value="tab.id">{{tab.title || tab.url}}</option></select></label><button class="primary spaced" :disabled="!hasExtension || !tabId || busy" @click="begin">去页面选取输入框</button><p class="hint">支持普通文本框及无富文本结构的可编辑区域。复杂 WPS/富文本编辑器需要专门适配；不会直接替换其格式结构。生成沿用现有 AI 设置。</p></section></template>
