<script setup lang="ts">
import { ref, watch } from "vue";
import { MAX_CONTEXT_TABS, readContextImage, type ContextTab } from "../shared/materialContext";
import { redactUrl } from "../shared/intranet/logRedact";
import type { AssistantContextFile, AssistantContextImage, RuntimeMessage } from "../shared/types";

const props = defineProps<{
  files: AssistantContextFile[];
  image?: AssistantContextImage;
  recipient: string;
  serviceLabel: string;
  serviceEndpoint: string;
  imageError: string;
  disabled?: boolean;
  pagesDisabled?: boolean;
}>();
const emit = defineEmits<{
  "update:files": [files: AssistantContextFile[]];
  "update:image": [image: AssistantContextImage | undefined];
  "update:confirmed": [confirmed: boolean];
  "update:busy": [busy: boolean];
}>();
const tabs = ref<ContextTab[]>([]);
const selected = ref<number[]>([]);
const showTabs = ref(false);
const busy = ref(false);
watch(busy, (value) => emit("update:busy", value));
const status = ref("");
const errors = ref<Record<number, string>>({});
const imageConfirmed = ref(false);
let imageRead = 0;

async function listTabs(): Promise<void> {
  busy.value = true;
  showTabs.value = true;
  status.value = "";
  try {
    const response = await chrome.runtime.sendMessage({ type: "yunai:listContextTabs" } satisfies RuntimeMessage) as
      { ok: boolean; tabs?: ContextTab[]; error?: string };
    if (!response?.ok) throw new Error(response?.error || "读取标签页列表失败。");
    tabs.value = response.tabs ?? [];
    selected.value = [];
    errors.value = {};
    if (!tabs.value.length) status.value = "当前窗口没有可选择的普通网页。";
  } catch (error) { status.value = error instanceof Error ? error.message : "读取标签页列表失败。"; }
  finally { busy.value = false; }
}

async function collectSelected(): Promise<void> {
  if (busy.value || !selected.value.length) return;
  if (new Set([...props.files.filter((file) => file.sourceUrl).map((file) => file.id), ...selected.value.map((id) => `tab-${id}`)]).size > MAX_CONTEXT_TABS) {
    status.value = `最多添加 ${MAX_CONTEXT_TABS} 个网页，请先移除部分材料。`;
    return;
  }
  busy.value = true;
  const collected: AssistantContextFile[] = [];
  for (const tab of tabs.value.filter((tab) => selected.value.includes(tab.id))) {
    delete errors.value[tab.id];
    try {
      const response = await chrome.runtime.sendMessage({ type: "yunai:collectContextTab", payload: { tabId: tab.id, url: tab.url } } satisfies RuntimeMessage) as
        { ok: boolean; file?: AssistantContextFile; error?: string };
      if (!response?.ok || !response.file) throw new Error(response?.error || "采集失败。");
      collected.push(response.file);
    } catch (error) { errors.value[tab.id] = error instanceof Error ? error.message : "采集失败。"; }
  }
  emit("update:files", [...props.files.filter((file) => !collected.some((item) => item.id === file.id)), ...collected]);
  status.value = `已添加 ${collected.length} 个网页。`;
  busy.value = false;
}

async function selectImage(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  const request = ++imageRead;
  busy.value = true;
  imageConfirmed.value = false;
  emit("update:confirmed", false);
  status.value = "";
  try {
    if (props.imageError) throw new Error(props.imageError);
    const image = await readContextImage(file, props.recipient);
    if (request !== imageRead) return;
    emit("update:image", image);
    imageConfirmed.value = false;
    emit("update:confirmed", false);
  } catch (error) { status.value = error instanceof Error ? error.message : "读取图片失败。"; }
  finally { busy.value = false; }
}

function removeImage(): void {
  imageRead += 1;
  emit("update:image", undefined);
  imageConfirmed.value = false;
  emit("update:confirmed", false);
}
</script>

<template>
  <section class="material-picker" aria-label="添加网页与图片材料">
    <div class="material-actions">
      <button type="button" :disabled="busy || disabled || pagesDisabled" @click="listTabs">选择标签页</button>
      <label class="image-file-label">
        <input type="file" accept="image/png,image/jpeg,image/webp" aria-label="添加图片" :disabled="busy || disabled || Boolean(imageError) || !recipient" @change="selectImage" />
        <span>添加图片</span>
      </label>
    </div>
    <p class="material-hint">网页最多 {{ MAX_CONTEXT_TABS }} 页；图片支持 PNG、JPEG、WebP，单张不超过 4 MB。</p>
    <p v-if="imageError" class="material-hint">{{ imageError }}</p>
    <section v-if="showTabs" class="context-tab-picker" aria-label="选择网页">
      <div class="material-actions"><strong>当前窗口 · 最多 {{ MAX_CONTEXT_TABS }} 页</strong><button type="button" :disabled="busy" @click="showTabs = false">收起</button></div>
      <div class="context-tab-list">
        <div v-for="tab in tabs" :key="tab.id" class="context-tab-row">
          <label><input v-model="selected" type="checkbox" :value="tab.id" :disabled="busy || disabled || pagesDisabled || (!selected.includes(tab.id) && selected.length >= MAX_CONTEXT_TABS)" /><span>{{ tab.title }}<small :title="redactUrl(tab.url)">{{ redactUrl(tab.url) }}</small></span></label>
          <p v-if="errors[tab.id]" role="alert">{{ errors[tab.id] }}</p>
        </div>
      </div>
      <button type="button" :disabled="busy || disabled || pagesDisabled || !selected.length" @click="collectSelected">{{ busy ? '正在读取…' : '读取选中的页面' }}</button>
    </section>
    <figure v-if="image" class="context-image-preview">
      <img :src="image.dataUrl" :alt="image.name" />
      <figcaption>{{ image.name }} <button type="button" :disabled="disabled" @click="removeImage">移除图片</button></figcaption>
      <p>接收服务：{{ serviceLabel }}<br />{{ serviceEndpoint }}</p>
      <label><input v-model="imageConfirmed" type="checkbox" :disabled="disabled || Boolean(imageError)" @change="emit('update:confirmed', imageConfirmed)" />确认在本次对话中向该服务发送原图。</label>
      <p class="material-hint">请使用支持图片的模型。关闭侧栏或恢复历史后，需要重新选图。</p>
    </figure>
    <p v-if="status" class="material-hint" role="status">{{ status }}</p>
  </section>
</template>

<style scoped>
.material-picker { margin: 10px 0; font-size: 12px; }
.material-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.material-picker button, .image-file-label { border: 1px solid var(--yunai-border); background: var(--yunai-soft); color: var(--yunai-text-body); border-radius: var(--yunai-radius-control); padding: 6px 10px; font: inherit; line-height: 1.5; cursor: pointer; transition: border-color 140ms ease, background 140ms ease, color 140ms ease; }
.material-picker button:hover:not(:disabled), .image-file-label:hover { border-color: var(--yunai-primary-border); background: var(--yunai-primary-soft); color: var(--yunai-primary); }
.material-picker button:disabled, .image-file-label:has(input:disabled) { opacity: .55; cursor: not-allowed; }
.image-file-label { position: relative; display: inline-flex; align-items: center; min-height: 32px; }
.image-file-label input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
.image-file-label input:disabled { cursor: not-allowed; }
.image-file-label:focus-within { outline: 2px solid var(--yunai-primary); outline-offset: 3px; }
.material-hint { color: var(--yunai-muted); line-height: 1.5; margin: 8px 0; }
.context-tab-picker { border: 1px solid var(--yunai-border); border-radius: var(--yunai-radius-control); padding: 10px; background: var(--yunai-soft); }
.context-tab-list { max-height: min(220px, 30dvh); overflow-y: auto; margin: 8px 0; padding: 2px; }
.context-tab-row label { display: flex; align-items: start; gap: 8px; padding: 7px 0; cursor: pointer; color: var(--yunai-text-secondary); }
.material-picker input[type="checkbox"] { flex: 0 0 16px; width: 16px; height: 16px; margin: 2px 0 0; padding: 0; }
.context-tab-row span { min-width: 0; flex: 1; overflow-wrap: anywhere; }
.context-tab-row small { display: block; color: var(--yunai-muted); margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.context-tab-row p { color: var(--yunai-danger); margin: 4px 0; }
.context-image-preview { margin: 10px 0 0; padding: 10px; border: 1px solid var(--yunai-border); border-radius: var(--yunai-radius-control); background: var(--yunai-soft); overflow-wrap: anywhere; }
.context-image-preview img { max-height: 160px; max-width: 100%; object-fit: contain; display: block; margin-bottom: 8px; }
.context-image-preview p, .context-image-preview label { line-height: 1.5; color: var(--yunai-text-secondary); }
.context-image-preview > label { display: flex; align-items: start; gap: 8px; }
</style>
