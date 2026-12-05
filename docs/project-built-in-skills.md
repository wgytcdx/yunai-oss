# 芋艿浏览器 Skill 开发与分发规范

适用版本：1.5.0。当前内置 33 个 Skill，直接在对话输入 `@名称` 运行；旧名称仍为别名。当前页脚本与 DSH 工具分别执行。

| Skill | 用途与范围 | 运行前确认 |
|---|---|---|
| 批量创建分支（`batch-create-branches`） | 按配置遍历多个内网仓库和多个分支，通过用户填写的同源 fetch 批量创建。 | 需要 |
| 选中内容转Markdown（`copy-selection-markdown`） | 读取当前选中的文字，整理为 Markdown 段落与列表并复制到剪贴板，返回字符数。 | 不要求 |
| 一键复制可见正文（`copy-visible-text`） | 抓取主内容区可见文字（排除导航/页眉/页脚/脚本/按钮），复制到剪贴板并返回字符数。 | 不要求 |
| CSS类名清单（`css-class-inventory`） | 统计页面所有元素 class 出现频次，返回 Top N 类名清单。 | 不要求 |
| 日期识别与高亮（`date-normalize`） | 识别正文中的有效日期并高亮，返回统一格式示例；不会改写页面中的日期文字。 | 需要 |
| 一键展开折叠内容（`expand-all-collapsed`） | 展开页面上 aria-expanded=false 的按钮、未打开的 details 以及含 collapsed 类名的折叠元素，返回展开数量。 | 需要 |
| 导出页面HTML（`export-annotated-html`） | 导出清理后的主内容文字与结构，保留部分页面标记；不打包外部图片、样式或 CSS Highlight 效果。 | 需要 |
| 页面导出Markdown（`export-page-markdown`） | 将当前内网页面的标题、段落、列表和代码整理为本地 Markdown 文件。 | 不要求 |
| 表格导出CSV（`export-table-csv`） | 把当前网页的 HTML 表格导出为可用 Excel 打开的本地 CSV。 | 不要求 |
| 表单字段清单（`form-field-inventory`） | 列出当前页面表单字段名称、类型和必填状态，便于核对内网业务表单。 | 不要求 |
| 标题锚点清单（`heading-anchor-map`） | 扫描 h1–h4 为每个标题生成 id 锚点并下载映射清单，方便分享定位。 | 不要求 |
| 页面关键词高亮（`highlight-keyword`） | 在当前页面高亮指定关键词，不改写原始正文。 | 不要求 |
| 图片替代文本体检（`image-alt-audit`） | 统计页面图片的 alt 情况，列出缺失 alt、空 alt 及 alt 与文件名相同的图片并返回计数汇总。 | 不要求 |
| 内联样式审计（`inline-style-audit`） | 统计含 style 属性的元素数量并列出高频内联样式属性。 | 不要求 |
| JSON美化高亮（`json-format-highlight`） | 找到页面中形似 JSON 的 pre/code 或选中文本，解析并格式化为 2 空格缩进并高亮。 | 需要 |
| 定时刷新登录态（`keep-login-alive`） | 在当前业务页面周期性发起低影响的同页请求，以延续空闲登录会话。 | 需要 |
| 图片懒加载补全（`lazy-load-images`） | 把页面中 loading=lazy 或未加载的图片强制立即加载。 | 需要 |
| 失效链接体检（`link-health-probe`） | 遍历同源链接并用 HEAD 请求探测可达性，汇总正常、失效与跳过的外站数量。 | 不要求 |
| 图片文本检查（`ocr-image-alt`） | 盘点图片与替代文本，标记缺失 alt 的图片；不识别图片像素，文字识别请使用截图 OCR。 | 不要求 |
| 页面变化监视（`page-change-watch`） | 用 MutationObserver 监视主内容区文本变化，在顶部轻提示显示默认 30 秒内的变化次数，可手动停止。 | 需要 |
| 页面目录导航（`page-outline`） | 从当前页面标题生成可点击的悬浮目录，快速跳转内网文档章节。 | 不要求 |
| 阅读进度条（`page-reading-progress`） | 在页面顶部插入细进度条并随滚动更新宽度，可重复执行先移除旧条。 | 不要求 |
| 正文词数统计（`page-word-counter`） | 统计主内容区中文字符数、英文词数、段落数并按中文 300 字/分钟估算阅读时长。 | 不要求 |
| 密码强度提示（`password-strength-guide`） | 读取页面密码框当前值的长度与字符类别（不显示明文），给出强度提示。 | 需要 |
| 番茄专注提醒（`pomodoro-reminder`） | 输入专注时长后在当前页面计时，到点以顶部悬浮消息提醒休息。 | 需要 |
| 打印友好视图（`print-friendly-view`） | 注入打印样式（白底黑字、隐藏导航/广告/悬浮按钮、表格边框）并调用打印。 | 需要 |
| 选中链接解析（`qr-decode-selection`） | 解析选中的文本或链接并整理 URL；图片二维码仅在浏览器支持时尝试少量 data URL 图片，不保证识别。 | 不要求 |
| 恢复表单草稿（`restore-form-draft`） | 把当前站点同一路径保存的表单草稿恢复到页面字段。 | 需要 |
| 站内链接清单（`same-origin-links`） | 提取当前页面指向同一站点的链接，去重并下载本地清单。 | 不要求 |
| 保存表单草稿（`save-form-draft`） | 把当前页面可编辑表单字段暂存到本浏览器，供同一页面刷新后恢复。 | 需要 |
| 页面标题转文件名（`slugify-export-title`） | 把当前网页标题转换为安全的 slug 文件名，去除特殊字符、空格转短横线并保留来源域名。 | 不要求 |
| 表格临时筛选（`table-filter`） | 按关键词临时显示表格匹配行，不修改原始业务数据。 | 不要求 |
| 表格数值统计（`table-statistics`） | 对当前网页表格的指定数值列计算数量、合计、平均值和极值。 | 不要求 |

## 1. 目标

芋艿提供两层浏览器 Skill：

- **项目内置 Skill**：由开发者审核，位于项目 `skills/`，随 build 进入扩展安装包。
- **用户 Skill**：扩展发布后，由使用者在设置页选择本地 Skill 目录并导入；修改文件后再次点击“选择并刷新”即可生效，无需重新 build。

两类 Skill 都能使用 `@Skill名称`、别名或配置的自然语言触发词。用户 Skill 代码保存在当前 Chrome 用户的 `chrome.storage.local` 中，不会随提问发送给大模型；执行时使用 Chrome `userScripts` API 注入当前网页。

## 2. 发布后由用户添加

设置 → 技能库中，内置技能可直接在对话用 @ 调用，无需复制。搜索框按名称、用途、ID 与别名筛选。维护者可载入内置副本，或新建自定义技能，在编辑器维护 `skill.json`、`SKILL.md` 和 `browser.js` 后保存。

运行用户脚本前需要确认，并需要 Chrome 扩展详情中的“允许用户脚本”（较旧版本使用开发者模式）。已有单文件导入格式保持兼容；ID 不能覆盖内置技能。修改副本不影响内置原件。

在对话输入框开头输入 @ 展示技能菜单，支持方向键、Enter/Tab 选择和 Esc 关闭。目录导入属于已有维护入口，不是使用内置技能的前提。

## 3. 单文件格式

复制 `skills/_template/browser-skill.js.example`，保存为：

```text
skills/my-browser-skill.js
```

文件必须以元数据注释开头：

```javascript
/* @yunai-skill
{
  "id": "my-browser-skill",
  "name": "我的浏览器技能",
  "description": "说明功能。",
  "aliases": ["我的技能"],
  "naturalLanguageTriggers": ["帮我执行我的技能"],
  "runtime": "browser",
  "world": "ISOLATED",
  "allowedMatches": ["https://*.example.com/*"],
  "requiresConfirmation": true
}
*/
(async () => {
  return { ok: true, message: "执行成功。" };
})();
```

作为用户 Skill 导入时不需要执行构建。作为项目内置 Skill 放入项目 `skills/` 后，执行 `npm run build`，生成器会自动完成：

1. 扫描 `skills/`；
2. 校验 id、入口、权限范围和元数据；
3. 生成 `src/generated/skillRegistry.ts`；
4. 将脚本复制到 `dist/skills/<id>/`；
5. 使对话解析器能够识别 `@名称`、别名和自然语言触发词。

## 4. 项目内置目录方式

需要同时保存详细说明时，使用：

```text
skills/my-browser-skill/
├── skill.json
├── SKILL.md
└── browser.js
```

首个参考案例位于 `skills/keep-login-alive/`。

## 5. 脚本返回协议

脚本必须是可等待的自执行函数，并返回：

```typescript
{
  ok: boolean;
  message: string;
}
```

只有真实返回 `ok: true`，芋艿才会报告执行成功。抛出异常、没有返回标准对象或者返回 `ok: false` 均视为失败。

## 6. 定时 Skill

在元数据中增加：

```json
"schedule": {
  "defaultIntervalMinutes": 10,
  "minIntervalMinutes": 1,
  "maxIntervalMinutes": 720
}
```

脚本仍然只负责执行一次。周期调度、任务恢复、停止、状态查询和连续失败暂停由芋艿统一处理。不要在页面脚本中使用永久 `setInterval`。

用户刷新同一 `id` 的脚本后，已经存在的定时任务会在下一轮读取并执行新代码；若删除该 `id`，定时任务在下一轮自动移除。刷新不会自动更改已存在任务的执行间隔，如需修改间隔，应先停止后重新启动。

## 7. 安全要求

- `allowedMatches` 必须尽量限制到真实业务域名。
- 涉及登录态、业务提交、文件修改的 Skill 必须确认后执行。
- 默认使用 `ISOLATED`；必须访问页面自身全局变量时才使用 `MAIN`。
- 脚本应可重复执行，不得重复注册监听器或持续修改页面结构。
- 不得下载并执行远程代码，不得执行模型输出的任意代码。
- 用户 Skill 无论元数据如何填写，芋艿都会强制在执行前要求确认；用户 Skill id 也不能覆盖项目内置 Skill。
- 单个用户 Skill 最大 256KB，最多 100 个，总大小最大 5MB。
- GET 当前页面也可能触发业务副作用；优先使用业务方提供的幂等保活或查询接口。
- 连续失败应停止或退避，不能持续请求异常系统。

## 8. 数据留存与当前边界

- 项目内置 Skill 保存在只读扩展安装包中，升级版本时由新安装包替换。
- 用户 Skill 的导入副本保存在当前 Chrome Profile 的扩展本地存储中；源 `.js` 仍由用户自行保存在本地目录。
- 芋艿不持续持有目录权限，也不后台监听源目录；更新需由用户主动重新选择目录。
- 卸载扩展或清除扩展站点数据会删除导入副本，源目录文件不受影响。浏览器同步和企业备份行为取决于 Chrome/企业策略，本功能不额外上传或备份。

当前只实现 `runtime: browser`。`.sh`、Node.js 和本机文件操作需要单独的本机或内网 Agent 执行器，Chrome 扩展不会直接运行 Shell。

## 1.5.0 命名与运行影响

二维码文本整理、图片 alt 检查、日期高亮和 HTML 导出均按实际行为命名，旧名称保留为别名。HTML 导出移除脚本、可执行属性、表单和外部资源，但普通业务文字仍需使用者核对。展开页面会点击控件、懒加载会请求图片、密码强度计算会读取密码框，这三项现在也要求运行确认。
