<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { renderMarkdown, updateMarkdown } from "../shared/markdown";
import { renderDshInteractionCards } from "../content/dshInteractionView";
import { renderDshProcess } from "../content/dshProcessView";
import { messageTimestamp, type HistoryMessage } from "../shared/conversationHistory";
import type { DshAnswer, DshQuestionState } from "../shared/types";

const props = defineProps<{ message: HistoryMessage; sessionId: string; active: boolean; busy?: boolean }>();
const stamp = computed(() => messageTimestamp(props.message));
const emit = defineEmits<{
  answered: [callId: string, patch: { answers?: DshAnswer[]; decision?: "allowed-once" | "rejected" }];
  regenerate: [messageId: string];
}>();
const body = ref<HTMLElement | null>(null);
const process = ref<HTMLElement | null>(null);
const interactions = ref<HTMLElement | null>(null);
const copyStatus = ref("");
const openState = new Map<string, boolean>();
let copyTimer = 0;
const codeCopyTimers = new Map<HTMLButtonElement, number>();

function renderBody(): void { if (body.value) updateMarkdown(body.value, props.message.content); }
function renderProcess(): void {
  const element = renderDshProcess(props.message, openState);
  process.value?.replaceChildren(...(element ? [element] : []));
}
const cardsById = new Map<string, { batch: DshQuestionState; node: HTMLElement }>();
function renderInteractions(): void {
  for (const batch of props.message.dshQuestions ?? []) {
    const old = cardsById.get(batch.callId);
    if (old?.batch === batch) continue;
    const card = renderDshInteractionCards([batch], {
      messageId: props.message.id,
      currentSessionId: () => props.sessionId,
      renderMarkdown,
      autoResizeTextarea: (element) => { element.style.height = `${Math.min(element.scrollHeight || 72, 160)}px`; },
      sendMessage: (message) => chrome.runtime.sendMessage(message),
      onAnswered: (callId, patch) => emit("answered", callId, patch)
    });
    if (old) old.node.replaceWith(card); else interactions.value?.append(card);
    cardsById.set(batch.callId, { batch, node: card });
  }
  if (!props.active) interactions.value?.querySelectorAll<HTMLButtonElement | HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("button, input, textarea, select").forEach((element) => { element.disabled = true; });
}
async function copy(text: string): Promise<void> {
  window.clearTimeout(copyTimer);
  try { await navigator.clipboard.writeText(text); copyStatus.value = "已复制"; }
  catch { copyStatus.value = "复制失败，请手动选择文字"; }
  copyTimer = window.setTimeout(() => { copyStatus.value = ""; }, 1800);
}
async function copyCode(event: MouseEvent): Promise<void> {
  const button = (event.target as Element)?.closest<HTMLButtonElement>("[data-code-copy]");
  const code = button?.closest(".yunai-code-block")?.querySelector("code")?.textContent;
  if (!button || code === undefined || code === null || button.disabled) return;
  const previousTimer = codeCopyTimers.get(button);
  if (previousTimer) {
    window.clearTimeout(previousTimer);
    codeCopyTimers.delete(button);
  }
  button.disabled = true;
  let ok = false;
  try {
    await navigator.clipboard.writeText(code);
    ok = true;
  } catch {
    ok = false;
  }
  if (!button.isConnected) return;
  button.disabled = false;
  button.classList.remove("is-copied", "is-failed");
  button.classList.add(ok ? "is-copied" : "is-failed");
  const label = ok ? "已复制" : "复制失败";
  const labelNode = button.querySelector("span");
  if (labelNode) labelNode.textContent = label;
  button.title = label;
  button.setAttribute("aria-label", label);
  const timer = window.setTimeout(() => {
    codeCopyTimers.delete(button);
    if (!button.isConnected) return;
    button.classList.remove("is-copied", "is-failed");
    const resetNode = button.querySelector("span");
    if (resetNode) resetNode.textContent = "复制";
    button.title = "复制代码";
    button.setAttribute("aria-label", "复制代码");
  }, 1800);
  codeCopyTimers.set(button, timer);
}
onMounted(() => { renderBody(); renderProcess(); renderInteractions(); });
onBeforeUnmount(() => {
  window.clearTimeout(copyTimer);
  for (const timer of codeCopyTimers.values()) window.clearTimeout(timer);
  codeCopyTimers.clear();
});
watch(() => props.message.content, renderBody);
watch(
  [
    () => props.message.toolEvents,
    () => props.message.toolEvents?.length,
    () => props.message.status,
    () => props.message.thinkingDurationMs,
    () => props.message.processDurationMs,
    () => props.message.dshQuestions?.length
  ],
  renderProcess
);
watch([() => props.message.dshQuestions, () => props.message.dshQuestions?.length, () => props.active], renderInteractions);
</script>

<template>
  <article class="message" :class="message.role" :aria-label="message.role === 'user' ? '我的消息' : '芋艿回复'">
    <span v-if="active && !message.content && !message.toolEvents?.length && !message.dshQuestions?.length" role="status">正在思考 <span class="yunai-loading-dots" aria-hidden="true"><span></span><span></span><span></span></span></span>
    <div v-if="message.role === 'user'" class="user-text">{{ message.content }}</div>
    <div v-else ref="body" @click="copyCode"></div>
    <p v-if="message.imageName && message.role === 'user'" class="notice">图片：{{ message.imageName }}（原图未保存）</p>
    <details v-if="message.sourceFiles?.length"><summary>材料来源 · {{ message.sourceFiles.length }} 项</summary><p v-for="file in message.sourceFiles" :key="file.id" class="source-url">{{ file.name }} · {{ file.sourceUrl || file.extension }}</p></details>
    <div ref="process"></div>
    <div ref="interactions"></div>
    <small v-if="!active && message.dshQuestions?.some((item) => !item.submitted)">历史交互记录</small>
    <p v-if="message.stopReason" class="notice">{{ message.stopReason }}</p>
    <div v-if="message.content || (message.role === 'assistant' && message.status !== 'streaming' && message.kind !== 'skill')" class="message-actions">
      <button v-if="message.content" type="button" @click="copy(message.content)">复制</button>
      <button v-if="message.role === 'assistant' && message.status !== 'streaming' && message.kind !== 'skill'" type="button" :disabled="busy" @click="emit('regenerate', message.id)">重新生成</button>
      <small role="status">{{ copyStatus }}</small>
    </div>
    <time v-if="stamp" :datetime="stamp.iso">{{ stamp.label }}</time>
  </article>
</template>
