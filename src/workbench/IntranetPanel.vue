<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";
import {
  AlignLeft, ArchiveRestore, Braces, Database, Eraser, FileDown, Gauge, Globe, Hash,
  Keyboard, ListFilter, ListTree, Pin, Quote, Route, Search, ShieldEllipsis, Sparkles, Stethoscope, TimerReset, X
} from "lucide-vue-next";
import {
  INTRANET_CATEGORIES,
  INTRANET_FEATURES,
  findIntranetFeature,
  intranetFeatureStatus,
  type IntranetCategory,
  type IntranetFeature,
  type IntranetIconName
} from "../shared/intranet/featureCatalog";
import { FEATURE_DEMOS } from "../shared/intranet/demos";

const ICONS: Record<IntranetIconName, typeof Braces> = {
  braces: Braces,
  "timer-reset": TimerReset,
  gauge: Gauge,
  sparkles: Sparkles,
  hash: Hash,
  "file-down": FileDown,
  pin: Pin,
  "list-filter": ListFilter,
  "archive-restore": ArchiveRestore,
  globe: Globe,
  keyboard: Keyboard,
  route: Route,
  eraser: Eraser,
  "list-tree": ListTree,
  quote: Quote,
  "align-left": AlignLeft,
  stethoscope: Stethoscope,
  "shield-ellipsis": ShieldEllipsis,
  database: Database
};

const keyword = ref("");
const category = ref<IntranetCategory | "全部">("全部");
const selected = ref<IntranetFeature | null>(null);
const dialogRef = ref<HTMLElement | null>(null);
let previousFocus: HTMLElement | null = null;
const input = ref("");
const param = ref("");
const output = ref("");
const error = ref("");
const running = ref(false);
const outputRef = ref<HTMLElement | null>(null);

const features = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return INTRANET_FEATURES.filter((feature) => {
    const inCategory = category.value === "全部" || feature.category === category.value;
    const haystack = `${feature.title} ${feature.category} ${feature.summary} ${feature.scene}`.toLowerCase();
    return inCategory && (!kw || haystack.includes(kw));
  });
});

const groups = computed(() =>
  INTRANET_CATEGORIES.map((name) => ({ name, items: features.value.filter((feature) => feature.category === name) })).filter(
    (group) => group.items.length
  )
);

const demo = computed(() => (selected.value ? FEATURE_DEMOS[selected.value.id] : undefined));

function open(feature: IntranetFeature) {
  previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  selected.value = feature;
  const current = FEATURE_DEMOS[feature.id];
  input.value = current?.sampleInput ?? "";
  param.value = current?.sampleParam ?? "";
  output.value = "";
  error.value = "";
  void nextTick(() => dialogRef.value?.querySelector<HTMLElement>("button")?.focus());
}

function close() {
  selected.value = null;
  void nextTick(() => previousFocus?.focus());
}

function onDialogKeydown(event: KeyboardEvent) {
  if (event.key === "Escape") { event.preventDefault(); close(); return; }
  if (event.key !== "Tab") return;
  const fields = Array.from(dialogRef.value?.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex='0']") ?? []);
  const first = fields[0], last = fields.at(-1);
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
}

function run() {
  if (!demo.value) return;
  running.value = true;
  error.value = "";
  try {
    output.value = demo.value.run(input.value, param.value);
    void nextTick(() => outputRef.value?.scrollTo({ top: 0, behavior: "smooth" }));
  } catch (cause) {
    output.value = "";
    error.value = cause instanceof Error ? cause.message : String(cause);
  } finally {
    running.value = false;
  }
}

function clear() {
  input.value = "";
  param.value = "";
  output.value = "";
  error.value = "";
}

onMounted(() => {
  // 支持从设置页或其他入口直达某个功能：tools.html?tool=intranet&feature=logRedact
  const id = new URLSearchParams(window.location.search).get("feature");
  const feature = id ? findIntranetFeature(id) : undefined;
  if (feature) open(feature);
});
</script>

<template>
  <section class="intranet-panel" aria-labelledby="intranet-title">
    <div :inert="!!selected">
    <header class="intranet-head">
      <div class="intranet-head-text">
        <h2 id="intranet-title">能力增强</h2>
        <p>查看 {{ INTRANET_FEATURES.length }} 项模块的接入状态并运行本地示例。演示不读取页面、不联网，也不修改实际设置。</p>
      </div>
      <span class="intranet-count">{{ INTRANET_FEATURES.length }} 个模块</span>
    </header>

    <div class="intranet-toolbar">
      <label class="intranet-search">
        <Search :size="16" aria-hidden="true" />
        <input v-model="keyword" type="search" placeholder="搜索功能、模块或关键词…" aria-label="搜索内网增强功能" />
      </label>
      <div class="intranet-chips" role="group" aria-label="按模块筛选">
        <button type="button" :class="{ 'is-active': category === '全部' }" @click="category = '全部'">全部</button>
        <button v-for="name in INTRANET_CATEGORIES" :key="name" type="button" :class="{ 'is-active': category === name }" @click="category = name">{{ name }}</button>
      </div>
    </div>

    <p v-if="!features.length" class="intranet-empty">没有匹配的功能，换个关键词或分类试试。</p>

    <div v-for="group in groups" :key="group.name" class="intranet-group">
      <h3 class="intranet-group-title">{{ group.name }}<span>{{ group.items.length }}</span></h3>
      <div class="intranet-grid">
        <button v-for="feature in group.items" :key="feature.id" type="button" class="intranet-card" @click="open(feature)">
          <span class="intranet-icon"><component :is="ICONS[feature.icon]" :size="18" aria-hidden="true" /></span>
          <span class="intranet-card-text">
            <strong>{{ feature.title }}</strong>
            <span class="badge">{{ intranetFeatureStatus(feature.id).label }}</span>
            <small>{{ feature.summary }}</small>
          </span>
          <span class="intranet-index">#{{ String(feature.order).padStart(2, "0") }}</span>
        </button>
      </div>
    </div>

    </div>
    <div v-if="selected" class="intranet-overlay" @click.self="close">
      <section ref="dialogRef" class="intranet-dialog" @keydown="onDialogKeydown" role="dialog" aria-modal="true" :aria-label="selected.title">
        <header class="intranet-dialog-head">
          <span class="intranet-icon is-large"><component :is="ICONS[selected.icon]" :size="20" aria-hidden="true" /></span>
          <div class="intranet-dialog-title">
            <h3>{{ selected.title }}</h3>
            <p>{{ selected.category }} · {{ intranetFeatureStatus(selected.id).label }}</p>
          </div>
          <button type="button" class="intranet-close" aria-label="关闭详情" @click="close"><X :size="18" /></button>
        </header>
        <div class="intranet-dialog-body">
          <p class="intranet-summary">{{ selected.summary }}</p>
          <p class="notice">{{ intranetFeatureStatus(selected.id).detail }}</p>
          <div class="intranet-scene">
            <span>内网场景</span>
            <p>{{ selected.scene }}</p>
          </div>
          <template v-if="demo">
            <div class="intranet-demo">
              <div class="intranet-demo-head">
                <h4>本地演示</h4>
                <span>示例不修改实际配置</span>
              </div>
              <label class="intranet-field">
                <span>{{ demo.inputLabel }}</span>
                <textarea v-model="input" rows="4" spellcheck="false" :placeholder="demo.inputPlaceholder"></textarea>
              </label>
              <label v-if="demo.paramLabel" class="intranet-field">
                <span>{{ demo.paramLabel }}</span>
                <input v-model="param" :placeholder="demo.paramPlaceholder" />
              </label>
              <div class="intranet-actions">
                <button type="button" class="intranet-primary" :disabled="running" @click="run">运行演示</button>
                <button type="button" @click="clear">清空</button>
              </div>
              <p v-if="error" class="intranet-error" role="alert">{{ error }}</p>
              <div v-if="output" class="intranet-output">
                <div class="intranet-output-head">输出结果</div>
                <pre ref="outputRef">{{ output }}</pre>
              </div>
            </div>
          </template>
        </div>
      </section>
    </div>
  </section>
</template>
