// 此文件由 scripts/generate-skills.mjs 生成，请勿手工编辑。
import type { BuiltInSkillDefinition } from "../shared/skills";

export const BUILT_IN_SKILLS: BuiltInSkillDefinition[] = [
  {
    "id": "batch-create-branches",
    "name": "批量创建分支",
    "description": "按配置遍历多个内网仓库和多个分支，通过用户填写的同源 fetch 批量创建。",
    "aliases": [
      "批量建分支",
      "创建多个分支"
    ],
    "naturalLanguageTriggers": [
      "批量创建开发分支",
      "给多个仓库创建分支"
    ],
    "runtime": "browser",
    "entry": "skills/batch-create-branches/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": true
  },
  {
    "id": "copy-selection-markdown",
    "name": "选中内容转Markdown",
    "description": "读取当前选中的文字，整理为 Markdown 段落与列表并复制到剪贴板，返回字符数。",
    "aliases": [
      "选区转Markdown",
      "复制选中文本"
    ],
    "naturalLanguageTriggers": [
      "把选中的内容转成Markdown",
      "复制选中文字为Markdown"
    ],
    "runtime": "browser",
    "entry": "skills/copy-selection-markdown/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  },
  {
    "id": "copy-visible-text",
    "name": "一键复制可见正文",
    "description": "抓取主内容区可见文字（排除导航/页眉/页脚/脚本/按钮），复制到剪贴板并返回字符数。",
    "aliases": [
      "复制正文",
      "复制可见文字"
    ],
    "naturalLanguageTriggers": [
      "复制当前页面可见正文",
      "提取并复制页面正文"
    ],
    "runtime": "browser",
    "entry": "skills/copy-visible-text/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  },
  {
    "id": "css-class-inventory",
    "name": "CSS类名清单",
    "description": "统计页面所有元素 class 出现频次，返回 Top N 类名清单。",
    "aliases": [
      "类名统计",
      "样式类名盘点"
    ],
    "naturalLanguageTriggers": [
      "统计页面CSS类名使用频次",
      "列出页面类名清单"
    ],
    "runtime": "browser",
    "entry": "skills/css-class-inventory/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  },
  {
    "id": "date-normalize",
    "name": "日期识别与高亮",
    "description": "识别正文中的有效日期并高亮，返回统一格式示例；不会改写页面中的日期文字。",
    "aliases": [
      "页面日期规范化",
      "日期统一格式",
      "规范化页面日期"
    ],
    "naturalLanguageTriggers": [
      "把页面日期统一成YYYY-MM-DD",
      "高亮并统一页面日期格式"
    ],
    "runtime": "browser",
    "entry": "skills/date-normalize/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": true
  },
  {
    "id": "expand-all-collapsed",
    "name": "一键展开折叠内容",
    "description": "展开页面上 aria-expanded=false 的按钮、未打开的 details 以及含 collapsed 类名的折叠元素，返回展开数量。",
    "aliases": [
      "展开全部折叠",
      "一键展开"
    ],
    "naturalLanguageTriggers": [
      "展开页面所有折叠内容",
      "把折叠区域全部展开"
    ],
    "runtime": "browser",
    "entry": "skills/expand-all-collapsed/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": true
  },
  {
    "id": "export-annotated-html",
    "name": "导出页面HTML",
    "description": "导出清理后的主内容文字与结构，保留部分页面标记；不打包外部图片、样式或 CSS Highlight 效果。",
    "aliases": [
      "高亮后导出HTML",
      "导出批注HTML",
      "带标记页面存档"
    ],
    "naturalLanguageTriggers": [
      "导出当前页面为带高亮的HTML",
      "把页面批注存档为HTML"
    ],
    "runtime": "browser",
    "entry": "skills/export-annotated-html/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": true
  },
  {
    "id": "export-page-markdown",
    "name": "页面导出Markdown",
    "description": "将当前内网页面的标题、段落、列表和代码整理为本地 Markdown 文件。",
    "aliases": [
      "导出页面",
      "保存页面Markdown"
    ],
    "naturalLanguageTriggers": [
      "把当前页面导出为Markdown",
      "保存当前页面为Markdown"
    ],
    "runtime": "browser",
    "entry": "skills/export-page-markdown/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  },
  {
    "id": "export-table-csv",
    "name": "表格导出CSV",
    "description": "把当前网页的 HTML 表格导出为可用 Excel 打开的本地 CSV。",
    "aliases": [
      "导出表格",
      "下载表格CSV"
    ],
    "naturalLanguageTriggers": [
      "导出当前页面表格",
      "把网页表格保存为CSV"
    ],
    "runtime": "browser",
    "entry": "skills/export-table-csv/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  },
  {
    "id": "form-field-inventory",
    "name": "表单字段清单",
    "description": "列出当前页面表单字段名称、类型和必填状态，便于核对内网业务表单。",
    "aliases": [
      "查看表单字段",
      "表单检查"
    ],
    "naturalLanguageTriggers": [
      "列出当前页面表单字段",
      "检查表单必填项"
    ],
    "runtime": "browser",
    "entry": "skills/form-field-inventory/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  },
  {
    "id": "heading-anchor-map",
    "name": "标题锚点清单",
    "description": "扫描 h1–h4 为每个标题生成 id 锚点并下载映射清单，方便分享定位。",
    "aliases": [
      "标题锚点",
      "生成标题目录锚点"
    ],
    "naturalLanguageTriggers": [
      "生成标题锚点清单",
      "给标题加锚点并导出"
    ],
    "runtime": "browser",
    "entry": "skills/heading-anchor-map/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  },
  {
    "id": "highlight-keyword",
    "name": "页面关键词高亮",
    "description": "在当前页面高亮指定关键词，不改写原始正文。",
    "aliases": [
      "高亮关键词",
      "查找关键词"
    ],
    "naturalLanguageTriggers": [
      "高亮页面关键词",
      "在页面标记关键词"
    ],
    "runtime": "browser",
    "entry": "skills/highlight-keyword/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  },
  {
    "id": "image-alt-audit",
    "name": "图片替代文本体检",
    "description": "统计页面图片的 alt 情况，列出缺失 alt、空 alt 及 alt 与文件名相同的图片并返回计数汇总。",
    "aliases": [
      "图片alt检查",
      "图片无障碍体检"
    ],
    "naturalLanguageTriggers": [
      "检查页面图片的alt",
      "统计图片替代文本问题"
    ],
    "runtime": "browser",
    "entry": "skills/image-alt-audit/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  },
  {
    "id": "inline-style-audit",
    "name": "内联样式审计",
    "description": "统计含 style 属性的元素数量并列出高频内联样式属性。",
    "aliases": [
      "行内样式审计",
      "内联样式统计"
    ],
    "naturalLanguageTriggers": [
      "审计页面内联样式",
      "统计行内style属性"
    ],
    "runtime": "browser",
    "entry": "skills/inline-style-audit/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  },
  {
    "id": "json-format-highlight",
    "name": "JSON美化高亮",
    "description": "找到页面中形似 JSON 的 pre/code 或选中文本，解析并格式化为 2 空格缩进并高亮。",
    "aliases": [
      "JSON格式化",
      "JSON美化"
    ],
    "naturalLanguageTriggers": [
      "美化页面中的JSON",
      "格式化并高亮JSON"
    ],
    "runtime": "browser",
    "entry": "skills/json-format-highlight/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": true
  },
  {
    "id": "keep-login-alive",
    "name": "定时刷新登录态",
    "description": "在当前业务页面周期性发起低影响的同页请求，以延续空闲登录会话。",
    "aliases": [
      "保持登录态",
      "保持登录",
      "刷新登录态"
    ],
    "naturalLanguageTriggers": [
      "定时刷新登录态",
      "保持登录态",
      "让登录态一直保持",
      "保持当前系统登录"
    ],
    "runtime": "browser",
    "entry": "skills/keep-login-alive/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": true,
    "schedule": {
      "defaultIntervalMinutes": 10,
      "minIntervalMinutes": 1,
      "maxIntervalMinutes": 720
    }
  },
  {
    "id": "lazy-load-images",
    "name": "图片懒加载补全",
    "description": "把页面中 loading=lazy 或未加载的图片强制立即加载。",
    "aliases": [
      "强制加载图片",
      "图片懒加载补全"
    ],
    "naturalLanguageTriggers": [
      "强制加载页面所有图片",
      "补全未加载的懒加载图片"
    ],
    "runtime": "browser",
    "entry": "skills/lazy-load-images/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": true
  },
  {
    "id": "link-health-probe",
    "name": "失效链接体检",
    "description": "遍历同源链接并用 HEAD 请求探测可达性，汇总正常、失效与跳过的外站数量。",
    "aliases": [
      "链接巡检",
      "同源链接检测"
    ],
    "naturalLanguageTriggers": [
      "检查页面链接是否失效",
      "巡检同源链接可达性"
    ],
    "runtime": "browser",
    "entry": "skills/link-health-probe/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  },
  {
    "id": "ocr-image-alt",
    "name": "图片文本检查",
    "description": "盘点图片与替代文本，标记缺失 alt 的图片；不识别图片像素，文字识别请使用截图 OCR。",
    "aliases": [
      "图片文字提取占位",
      "图片OCR清单",
      "图片替代文本盘点"
    ],
    "naturalLanguageTriggers": [
      "盘点页面图片的替代文本",
      "统计图片缺少alt的情况"
    ],
    "runtime": "browser",
    "entry": "skills/ocr-image-alt/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  },
  {
    "id": "page-change-watch",
    "name": "页面变化监视",
    "description": "用 MutationObserver 监视主内容区文本变化，在顶部轻提示显示默认 30 秒内的变化次数，可手动停止。",
    "aliases": [
      "页面变化提醒",
      "监视页面改动"
    ],
    "naturalLanguageTriggers": [
      "监视页面内容变化",
      "盯住页面文本改动并提示"
    ],
    "runtime": "browser",
    "entry": "skills/page-change-watch/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": true
  },
  {
    "id": "page-outline",
    "name": "页面目录导航",
    "description": "从当前页面标题生成可点击的悬浮目录，快速跳转内网文档章节。",
    "aliases": [
      "文档目录",
      "页面大纲"
    ],
    "naturalLanguageTriggers": [
      "显示当前页面目录",
      "生成页面大纲"
    ],
    "runtime": "browser",
    "entry": "skills/page-outline/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  },
  {
    "id": "page-reading-progress",
    "name": "阅读进度条",
    "description": "在页面顶部插入细进度条并随滚动更新宽度，可重复执行先移除旧条。",
    "aliases": [
      "阅读进度",
      "页面进度条"
    ],
    "naturalLanguageTriggers": [
      "显示页面阅读进度条",
      "在顶部加阅读进度"
    ],
    "runtime": "browser",
    "entry": "skills/page-reading-progress/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  },
  {
    "id": "page-word-counter",
    "name": "正文词数统计",
    "description": "统计主内容区中文字符数、英文词数、段落数并按中文 300 字/分钟估算阅读时长。",
    "aliases": [
      "正文词数",
      "页面字数统计"
    ],
    "naturalLanguageTriggers": [
      "统计正文中文字数和英文词数",
      "估算页面阅读时长"
    ],
    "runtime": "browser",
    "entry": "skills/page-word-counter/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  },
  {
    "id": "password-strength-guide",
    "name": "密码强度提示",
    "description": "读取页面密码框当前值的长度与字符类别（不显示明文），给出强度提示。",
    "aliases": [
      "口令强度检查",
      "密码强度评估"
    ],
    "naturalLanguageTriggers": [
      "检查当前密码框强度",
      "评估页面密码强度"
    ],
    "runtime": "browser",
    "entry": "skills/password-strength-guide/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": true
  },
  {
    "id": "pomodoro-reminder",
    "name": "番茄专注提醒",
    "description": "输入专注时长后在当前页面计时，到点以顶部悬浮消息提醒休息。",
    "aliases": [
      "番茄钟",
      "专注提醒"
    ],
    "naturalLanguageTriggers": [
      "开始一个番茄钟",
      "提醒我休息"
    ],
    "runtime": "browser",
    "entry": "skills/pomodoro-reminder/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": true
  },
  {
    "id": "print-friendly-view",
    "name": "打印友好视图",
    "description": "注入打印样式（白底黑字、隐藏导航/广告/悬浮按钮、表格边框）并调用打印。",
    "aliases": [
      "打印视图",
      "打印优化"
    ],
    "naturalLanguageTriggers": [
      "切换到打印友好视图",
      "优化后打印当前页面"
    ],
    "runtime": "browser",
    "entry": "skills/print-friendly-view/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": true
  },
  {
    "id": "qr-decode-selection",
    "name": "选中链接解析",
    "description": "解析选中的文本或链接并整理 URL；图片二维码仅在浏览器支持时尝试少量 data URL 图片，不保证识别。",
    "aliases": [
      "选区二维码识别",
      "扫码文本清洗",
      "二维码解析"
    ],
    "naturalLanguageTriggers": [
      "解析选中的二维码内容",
      "识别当前选区二维码"
    ],
    "runtime": "browser",
    "entry": "skills/qr-decode-selection/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  },
  {
    "id": "restore-form-draft",
    "name": "恢复表单草稿",
    "description": "把当前站点同一路径保存的表单草稿恢复到页面字段。",
    "aliases": [
      "恢复已填表单",
      "读取表单草稿"
    ],
    "naturalLanguageTriggers": [
      "恢复当前表单草稿",
      "把表单草稿填回来"
    ],
    "runtime": "browser",
    "entry": "skills/restore-form-draft/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": true
  },
  {
    "id": "same-origin-links",
    "name": "站内链接清单",
    "description": "提取当前页面指向同一站点的链接，去重并下载本地清单。",
    "aliases": [
      "提取站内链接",
      "内网链接清单"
    ],
    "naturalLanguageTriggers": [
      "整理当前页面站内链接",
      "导出站内链接"
    ],
    "runtime": "browser",
    "entry": "skills/same-origin-links/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  },
  {
    "id": "save-form-draft",
    "name": "保存表单草稿",
    "description": "把当前页面可编辑表单字段暂存到本浏览器，供同一页面刷新后恢复。",
    "aliases": [
      "暂存表单",
      "备份表单填写"
    ],
    "naturalLanguageTriggers": [
      "保存当前表单草稿",
      "暂存已填写的表单"
    ],
    "runtime": "browser",
    "entry": "skills/save-form-draft/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": true
  },
  {
    "id": "slugify-export-title",
    "name": "页面标题转文件名",
    "description": "把当前网页标题转换为安全的 slug 文件名，去除特殊字符、空格转短横线并保留来源域名。",
    "aliases": [
      "标题转文件名",
      "安全文件名"
    ],
    "naturalLanguageTriggers": [
      "把页面标题转成文件名",
      "生成安全的导出文件名"
    ],
    "runtime": "browser",
    "entry": "skills/slugify-export-title/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  },
  {
    "id": "table-filter",
    "name": "表格临时筛选",
    "description": "按关键词临时显示表格匹配行，不修改原始业务数据。",
    "aliases": [
      "筛选表格行",
      "表格关键词过滤"
    ],
    "naturalLanguageTriggers": [
      "筛选当前页面表格",
      "按关键词过滤表格"
    ],
    "runtime": "browser",
    "entry": "skills/table-filter/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  },
  {
    "id": "table-statistics",
    "name": "表格数值统计",
    "description": "对当前网页表格的指定数值列计算数量、合计、平均值和极值。",
    "aliases": [
      "统计表格列",
      "表格求和"
    ],
    "naturalLanguageTriggers": [
      "统计当前表格数值",
      "计算表格列合计"
    ],
    "runtime": "browser",
    "entry": "skills/table-statistics/browser.js",
    "world": "ISOLATED",
    "allowedMatches": [
      "http://*/*",
      "https://*/*"
    ],
    "requiresConfirmation": false
  }
];
