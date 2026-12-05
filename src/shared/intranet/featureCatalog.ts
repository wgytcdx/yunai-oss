// 能力增强功能目录：网页工具「能力增强」板块的唯一数据源。
// 19 个功能点均为 src/shared/intranet/ 下的可测试纯逻辑，这里只描述展示信息。
export type IntranetCategory = "AI 服务与提示词" | "对话与历史" | "设置与体验" | "页面与内容" | "诊断与运维";

export type IntranetIconName =
  | "braces"
  | "timer-reset"
  | "gauge"
  | "sparkles"
  | "hash"
  | "file-down"
  | "pin"
  | "list-filter"
  | "archive-restore"
  | "globe"
  | "keyboard"
  | "route"
  | "eraser"
  | "list-tree"
  | "quote"
  | "align-left"
  | "stethoscope"
  | "shield-ellipsis"
  | "database";

export interface IntranetFeature {
  id: string;
  order: number;
  title: string;
  category: IntranetCategory;
  icon: IntranetIconName;
  summary: string;
  scene: string;
  entry: string;
}

export const INTRANET_CATEGORIES: IntranetCategory[] = [
  "AI 服务与提示词",
  "对话与历史",
  "设置与体验",
  "页面与内容",
  "诊断与运维"
];

export const INTRANET_FEATURES: IntranetFeature[] = [
  {
    id: "promptTemplate",
    order: 1,
    title: "提示词模板变量",
    category: "AI 服务与提示词",
    icon: "braces",
    summary: "六个动作提示词支持 title、domain、date、action、source 变量，发送前统一渲染。",
    scene: "为 OA 待办、WPS 修订、内网 Git 提交说明定制带来源与日期的标准提示词，避免每次手填上下文。",
    entry: "shared/intranet/promptTemplate.ts"
  },
  {
    id: "requestPolicy",
    order: 2,
    title: "内网服务请求策略",
    category: "AI 服务与提示词",
    icon: "timer-reset",
    summary: "可配置超时、最大重试次数与指数退避，并给出需要重试的状态码集合。",
    scene: "内网流式接口在早晚高峰或网关重启时首包易超时，统一重试策略减少“连接中断”误报。",
    entry: "shared/intranet/requestPolicy.ts"
  },
  {
    id: "tokenBudget",
    order: 3,
    title: "内网文档预算估算",
    category: "AI 服务与提示词",
    icon: "gauge",
    summary: "按中文约 1 字 1 token 估算，超预算时给出保留开头与结尾的裁剪建议。",
    scene: "把超长的制度文件、会议纪要喂给容量有限的内网模型前，先评估并安全裁剪。",
    entry: "shared/intranet/tokenBudget.ts"
  },
  {
    id: "replyCleaner",
    order: 4,
    title: "内网回复清理",
    category: "AI 服务与提示词",
    icon: "sparkles",
    summary: "去除“已完成思考”等残留、统一项目符号、压缩多余空行与装饰分隔线。",
    scene: "把 AI 结论直接粘贴进 OA 汇报或 WPS 公文时，保持干净排版。",
    entry: "shared/intranet/replyCleaner.ts"
  },
  {
    id: "conversationTitle",
    order: 5,
    title: "内网对话标题派生",
    category: "对话与历史",
    icon: "hash",
    summary: "识别业务单号（如 PO-2026-031）并结合动作生成标题，超长自动截断。",
    scene: "历史对话列表按单号一眼定位“这单采购 / 这个需求”的审批复盘。",
    entry: "shared/intranet/conversationTitle.ts"
  },
  {
    id: "conversationExport",
    order: 6,
    title: "对话导出增强",
    category: "对话与历史",
    icon: "file-down",
    summary: "导出 Markdown 支持仅选轮次、附时间戳与页面来源。",
    scene: "把与 AI 的讨论整理成 OA 汇报或知识库条目，保留出处与时间。",
    entry: "shared/intranet/conversationExport.ts"
  },
  {
    id: "recentTasksPin",
    order: 7,
    title: "最近任务固定与排序",
    category: "对话与历史",
    icon: "pin",
    summary: "常用任务可置顶固定，其余按最近使用时间排序，并限制显示数量。",
    scene: "每天反复用“总结”“翻译”的人把常用动作固定在最近任务顶部。",
    entry: "shared/intranet/recentTasksPin.ts"
  },
  {
    id: "conversationFilter",
    order: 8,
    title: "对话高级过滤",
    category: "对话与历史",
    icon: "list-filter",
    summary: "按动作类型、是否含文件、字数区间筛选历史对话。",
    scene: "只看“总结”类，或复盘超过 3000 字的长文档处理记录。",
    entry: "shared/intranet/conversationFilter.ts"
  },
  {
    id: "settingsBackup",
    order: 9,
    title: "设置导入导出",
    category: "设置与体验",
    icon: "archive-restore",
    summary: "JSON 备份恢复；默认把 API Key 脱敏为占位符，导入时保留本机密钥。",
    scene: "内网同事在本人多台机器间同步服务地址、提示词与排除域名等配置。",
    entry: "shared/intranet/settingsBackup.ts"
  },
  {
    id: "siteActionPrefs",
    order: 10,
    title: "站点级动作偏好",
    category: "设置与体验",
    icon: "globe",
    summary: "按域名设置默认动作，支持子域匹配；只突出动作，不自动发送。",
    scene: "OA 域默认“总结”、WPS 域默认“解释”、内网 Git 域默认“自定义”，进入即用对动作。",
    entry: "shared/intranet/siteActionPrefs.ts"
  },
  {
    id: "shortcutAudit",
    order: 11,
    title: "快捷键冲突校验",
    category: "设置与体验",
    icon: "keyboard",
    summary: "规范化快捷键写法，检测缺少修饰键与多个命令重复占用。",
    scene: "部署时统一检查 Ctrl+K / Ctrl+J 等是否与浏览器或其他扩展冲突。",
    entry: "shared/intranet/shortcutAudit.ts"
  },
  {
    id: "onboarding",
    order: 12,
    title: "首次使用引导进度",
    category: "设置与体验",
    icon: "route",
    summary: "分步引导清单与完成度：配置服务 → 选模型 → 试总结 → 绑快捷键，支持关闭。",
    scene: "新同事首次部署后按步骤完成内网服务配置与试跑，减少反复询问。",
    entry: "shared/intranet/onboarding.ts"
  },
  {
    id: "pageTextBoost",
    order: 13,
    title: "正文采集增强",
    category: "页面与内容",
    icon: "eraser",
    summary: "去除页码、打印时间、内部资料、页脚等样板行，合并近重复行并压缩空行。",
    scene: "从 OA / WPS 导出的正文常夹带页码与“打印时间”，清理后再交给 AI 更准。",
    entry: "shared/intranet/pageTextBoost.ts"
  },
  {
    id: "pageDigest",
    order: 14,
    title: "页面摘要骨架",
    category: "页面与内容",
    icon: "list-tree",
    summary: "从超长正文抽取标题与章节要点，形成受控长度的摘要骨架。",
    scene: "制度 / 规范类长文先成骨架再喂模型，兼顾完整性与上下文预算。",
    entry: "shared/intranet/pageDigest.ts"
  },
  {
    id: "pageQuotes",
    order: 15,
    title: "引用与代码块提取",
    category: "页面与内容",
    icon: "quote",
    summary: "抽取 blockquote 与 fenced code 块，生成可引用的清单。",
    scene: "追问“依据哪一条”时，把规范条款引用与 Git 代码片段一起带上。",
    entry: "shared/intranet/pageQuotes.ts"
  },
  {
    id: "selectionNormalize",
    order: 16,
    title: "选区规范化",
    category: "页面与内容",
    icon: "align-left",
    summary: "合并软换行（上一行未以句末标点结尾）、统一项目符号、折叠多余空格。",
    scene: "从 OA / WPS 复制出的段落常被软换行截断，规范化后语义完整。",
    entry: "shared/intranet/selectionNormalize.ts"
  },
  {
    id: "diagnosticsPlus",
    order: 17,
    title: "内网诊断报告增强",
    category: "诊断与运维",
    icon: "stethoscope",
    summary: "检查三种接入方式的地址与凭据配置；不验证网络、模型或工具是否可用。",
    scene: "上线前“一键体检”内网服务地址是否可达、权限是否齐全、存储是否将满。",
    entry: "shared/intranet/diagnosticsPlus.ts"
  },
  {
    id: "logRedact",
    order: 18,
    title: "请求日志脱敏增强",
    category: "诊断与运维",
    icon: "shield-ellipsis",
    summary: "对 URL 敏感查询参数、Authorization / Bearer、疑似密钥键值脱敏，并去除账号与片段。",
    scene: "排查故障导出日志分享给研发时，避免泄露 token、签名与内网链接参数。",
    entry: "shared/intranet/logRedact.ts"
  },
  {
    id: "indexHealth",
    order: 19,
    title: "本地索引健康检查",
    category: "诊断与运维",
    icon: "database",
    summary: "统计文件类型分布、地址异常失效项、索引体积，并给出清理与目录选择建议。",
    scene: "本地文件夹索引变大或选错目录时，快速定位问题并清理。",
    entry: "shared/intranet/indexHealth.ts"
  }
];

export function listIntranetFeatures(category?: IntranetCategory): IntranetFeature[] {
  const features = category ? INTRANET_FEATURES.filter((feature) => feature.category === category) : INTRANET_FEATURES;
  return [...features].sort((a, b) => a.order - b.order);
}

export function findIntranetFeature(id: string): IntranetFeature | undefined {
  return INTRANET_FEATURES.find((feature) => feature.id === id);
}

export function countIntranetFeatures(category?: IntranetCategory): number {
  return category ? INTRANET_FEATURES.filter((feature) => feature.category === category).length : INTRANET_FEATURES.length;
}

export function intranetFeatureStatus(id: string): { label: string; detail: string } {
  const integrated: Record<string, string> = {
    promptTemplate: "已接入企业服务、模型 API 与 DSH 的六动作提示词。",
    siteActionPrefs: "设置页维护站点默认动作；打开选区面板时突出匹配动作，不自动发送。",
    onboarding: "设置页常规区域提供首次使用清单，手动确认的进度随设置保存。",
    conversationTitle: "历史新建标题已识别业务单号；用户自定义标题保持不变。",
    diagnosticsPlus: "已接入设置页系统诊断，支持三种服务的静态配置检查；不验证网络可达性。",
    selectionNormalize: "选区预览提供整理文字和恢复原文，确认后再发送。"
  };
  const partial: Record<string, string> = {
    logRedact: "服务地址展示和请求日志已统一隐藏敏感参数；正文规则仍为示例。",
    tokenBudget: "发送区已展示字数与 token 估算；本例裁剪建议不会自动应用。",
    settingsBackup: "设置页已有独立的配置备份功能；本例不执行真实导入或恢复。"
  };
  if (integrated[id]) return { label: "已接入", detail: integrated[id] };
  if (partial[id]) return { label: "部分接入", detail: partial[id] };
  return { label: "仅本地演示", detail: "已有独立模块和测试，尚未接入对应的日常操作流程。" };
}
