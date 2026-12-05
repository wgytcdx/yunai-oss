# 芋艿 · Yunai

[![Version](https://img.shields.io/badge/version-v1.7.3-10b981)](./CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)
[![Manifest](https://img.shields.io/badge/Chrome%20%2F%20Edge-Manifest%20V3%20(%3E%3D135)-2563eb)](./public/manifest.json)
[![OCR](https://img.shields.io/badge/OCR-100%25%20Local%20Tesseract%20WASM-8b5cf6)](./THIRD_PARTY_NOTICES.md)
[![Gateway](https://img.shields.io/badge/DSH%20Gateway-0%20npm%20packages-0ea5e9)](./integrations/dsh-yunai-gateway)
[![Telemetry](https://img.shields.io/badge/telemetry-0%20tracking%20%2F%20local--first-f59e0b)](./SECURITY.md)
[![Tests](https://img.shields.io/badge/tests-Vitest%20%2B%20CI-10b981)](./.github/workflows/chrome-extension.yml)
[![LINUX DO](https://img.shields.io/badge/Community-LINUX%20DO-ffb000)](https://linux.do)

**简体中文** | [English](./README.en.md)

面向深度网页阅读、跨系统表单流转、100% 本地离线截图 OCR 与多模型/Agent 协同的**本地优先、零遥测 Chrome / Edge Manifest V3 智能网页工作台扩展**。

当前版本：**v1.7.3** · [实机演示图集](docs/product-showcase.md) · [完全体五件套](#-完全体推荐形态五位一体打造本地优先网页智能工作流) · [核心特性](#-核心特性) · [典型使用场景](#-典型使用场景) · [系统架构](#-系统架构) · [快速开始](#-开箱即用快速开始human--agent-friendly) · [目录与文档](#-目录结构与文档索引) · [社区与致谢](#-社区与致谢) · [Changelog](#changelog)

---

## 📖 项目简介

在日常研发排障、长篇技术文档精读、跨业务系统表单录入以及多模型协同办公时，常见浏览器插件与纯聊天网页往往存在四大痛点：**多标签页与本地文档材料来回摘抄割裂、云端截图 OCR 与隐式统计埋点带来隐私外泄隐患、纯问答对话框无法就地完成跨页填表与故障现场录制、云端 API 与本机编码智能体（Agent）彼此孤立**。

**芋艿（Yunai）** 以运行在浏览器本地的 **Manifest V3 受控后台与 IndexedDB 凭据隔离保险箱（`secretStore`）** 为核心，结合 `closed` Shadow DOM 页内浮窗、浏览器原生 `sidePanel`、本机离线 WASM Tesseract 中英双语 OCR、**五合一网页就地生产力工作台**、**33 个内置浏览器 `@Skill` 自动化脚本**以及零外部依赖的 **`dsh-yunai-gateway` 实时流式协同网关**，将「读资料、识截图、跑脚本、搬表单、录现场、连 Agent」收敛至同一套零遥测、可审计的本地工作流中。

---

## 🖼️ 全功能实机演示概览（[查看完整 6 幕 `@2x` 高清产品宣传手册 →](docs/product-showcase.md)）

![芋艿五合一网页工具工作台实机截图](docs/images/showcase/03-workbench-tools.webp)

| 原生浏览器侧栏（多标签上下文 + DSH 实时流） | 380px 紧凑工具栏启动器（提问 + 本地/书签/历史检索） |
| :---: | :---: |
| ![浏览器侧栏实机截图](docs/images/showcase/01-sidepanel-chat.webp) | ![工具栏启动器实机截图](docs/images/showcase/02-popup-launcher.webp) |
| **33 个内置 `@Skill` 与三文件在线 IDE（Codex 深色）** | **三版双色主题系统 × 可插拔 AI 服务中心（Claude 浅色）** |
| ![Skill 在线编辑器](docs/images/showcase/04-skill-studio.webp) | ![AI 服务与主题配置](docs/images/showcase/05-ai-services-themes.webp) |

> 📸 更多 `@2x` 高清实机截图（含 **19 项工程增强能力状态矩阵与零联网本地交互沙箱**、多端主题细节与全链路能力拆解）请查阅 **[《芋艿（Yunai）全功能实机演示与产品宣传手册》](docs/product-showcase.md)**。

---

## 🏆 完全体推荐形态：五位一体打造本地优先网页智能工作流

芋艿采用全模块可插拔架构，**仅需 Chrome / Edge 浏览器 + 任一模型 API Key（甚至开启零联网「离线示例」模式）即可 30 秒开箱跑通**；若希望在重度研发排障与日常信息处理中发挥十倍提效乘数，推荐按需组合以下**黄金五件套**：

```mermaid
flowchart TB
    UI["🖥️ 五端无缝交互入口<br/>(划词六动作 · 页内浮窗 · 380px 弹窗 · 原生侧栏 · 工作台)"] <-->|"草稿/文件上下文无损接力"| CORE["🛡️ 芋艿 MV3 本地优先内核<br/>(零遥测 · IndexedDB 凭据隔离 · 静态诊断)"]
    CTX["📚 多源材料与离线视觉<br/>(多标签页勾选 · 本地 PDF/DOCX · WASM 离线 OCR)"] --> CORE
    AUTO["🧰 五合一网页工具 + 33 项 @Skill<br/>(跨页字段搬运 · 页内改写 · 故障录制 · 状态盯守)"] <--> CORE
    CORE <-->|"标准 SSE 直连 / 多渠道聚合"| API["💎 多模型 API / 聚合网关<br/>(OpenAI · Anthropic · Gemini · Magpie 免费/订阅池)"]
    CORE <-->|"逐字流式 SSE + 逐次授权 yunai_read_page"| DSH["🤖 本机 DSH Agent 协同网关<br/>(dsh-yunai-gateway · 代码库联调与受控读页)"]
```

| 黄金组件 | 角色定位 | 为什么组合后会产生质变？ |
| :--- | :--- | :--- |
| **1. 五端无缝交互入口**<br/>*（随手唤起不打断心流）* | 全场景触达前台 | 阅读时划词即出六动作，轻度追问用页内 `closed` Shadow DOM 浮窗或 `380px` 弹窗检索，重度研读一键把草稿与已挂文件无损接力至**浏览器原生 `sidePanel`**，全程无需切离当前标签页。 |
| **2. 多源上下文 + 本地离线 OCR**<br/>*（高隐私材料组装器）* | 零外泄信息底座 | 支持同时勾选多个打开标签页正文、挂载本地 `PDF / DOCX / TXT / MD`（实时预估字数与 Token），遇到图表/扫描件按 `Ctrl/Cmd + J` 在本机 WASM 内完成中英双语 OCR，原始截图字节绝不出本机。 |
| **3. 五合一网页工作台 + 33 项 `@Skill`**<br/>*（从“能聊天”进化到“能干活”）* | 网页就地执行手 | 对话框输入 `@` 秒级提取大纲、导出表格 CSV、巡检死链；打开工作台即可**跨系统映射搬运 20 个表单字段（支持整组撤回且绝不自动点提交）**、逐处采纳输入框改写，或一键录制脱敏的离线 HTML/MD 故障报告。 |
| **4. 多模型直连 / API 聚合网关**<br/>*（按场景灵活选模型）* | 弹性推理大脑 | 原生内置 OpenAI 兼容、Anthropic Claude、Google Gemini 独立配置档案，亦可无缝对接本机 **Magpie** 等 OpenAI 兼容聚合网关，日常翻译总结走高速轻量池、复杂推理切旗舰模型。 |
| **5. `dsh-yunai-gateway` 协同桥**<br/>*（网页现场直连本机代码库）* | 跨端排障闭环 | 通过仓库自带的零依赖网关连上本机 **DSH Agent**：在浏览器侧栏直接查看实时逐字流与折叠工具耗时，并在人工逐次预览确认后向 Agent 安全回传当前网页正文（`yunai_read_page`），打通「线上报错页 ↔ 本地源码修复」最后一公里。 |

---

## ✨ 核心特性

### 1. 五端无缝交互与上下文无损接力
- **全场景入口覆盖**：内置网页**划词六动作**（解释 / 总结 / 翻译 / 扩写 / 缩写 / 自定义）、**页内 `closed` Shadow DOM 隔离浮窗/侧栏**、**`380px` 工具栏快捷启动器**、**浏览器原生 `sidePanel`** 与**独立网页工具工作台**。
- **跨入口草稿接力与中文输入法防误触**：在工具栏弹窗输入问题并挂载多份本地参考文档后，遇到浏览器受限页或长对话可一键无损接力至原生侧栏继续执行；全端统一 `Enter` 发送、`Shift + Enter` 换行并内置中文 IME 组合态防护。
- **稳定块冻结流式 Markdown**：自研安全 Markdown 渲染管线，流式输出期间自动冻结前置已完成段落与代码块横向滚动条位置，支持一键复制代码、展开引用与任务清单渲染。

### 2. 主动式多源材料与 100% 本地离线 OCR
- **显式可控的上下文边界**：直接提问默认**绝不暗中抓取当前网页**；仅在用户主动点击「总结当前页」或在侧栏勾选多个标签页时采集可读 DOM 正文，发送前直观展示字符数、Token 粗估与截断提示。
- **本地文档解析与三合一速查**：支持解析本地 `PDF / DOCX / TXT / MD` 文档与按需授权本地目录索引；弹窗「找资料」模式并发检索本地索引、书签与浏览历史（书签与历史仅供本地跳转，绝不拼入 AI Prompt）。
- **本机 WASM Tesseract 圈选识图**：快捷键 `Ctrl/Cmd + J` 拖拽圈选当前可视区域，完全在扩展 Offscreen / Sandbox 内使用内置 Apache-2.0 中英双语模型完成识别，识别文本经确认后再交由模型处理。

### 3. 五合一网页就地生产力工作台
- **跨系统字段搬运（`transfer`）**：从来源网页提取结构化键值或点选文本，绑定目标页面的输入框、下拉框或复选框，预览前后差异后安全回填（单次上限 `20` 个字段，**只填值绝不自动点提交**，支持一键整组撤回原值）。
- **页内输入框改写（`inline`）**：选中页面文本域或局部段落，按指定语气生成润色方案，支持**逐处差异勾选采纳**与一键还原。
- **故障现场录制（`incident`）**：按需记录复现点击步骤、控制台报错与失败网络请求摘要，经人工筛查脱敏后导出独立可离线打开的 `HTML / Markdown` 排障报告。
- **状态关注（`monitor`）与站点小问号（`help`）**：支持定时巡检指定页面区域文本变化并发送桌面提醒，以及为复杂内部系统表单控件挂载可导入导出的就地气泡说明包。

### 4. 33 个内置浏览器 `@Skill` 与三文件在线 IDE
- **开箱即用的页面技能库**：对话输入 `@` 即可补全调用 **33 个内置技能**（涵盖章节大纲提取、表格转 CSV/Markdown、代码块汇总、全文净化、死链检查、日期格式归一化、图片懒加载展开、番茄钟轻提醒等）。
- **在线三文件工作区（`skill.json / SKILL.md / browser.js`）**：支持将任意内置技能一键复制为个人副本在线改造，细粒度配置站点匹配白名单（`allowedMatches`）、执行前人工确认开关与定时调度，切换或关闭页面前自动拦截未保存改动。

### 5. 安全隔离边界、三版双色主题与免配升级备份
- **零遥测与扩展源凭据保险箱**：**100% 移除一切第三方统计 SDK 与行为上报逻辑**；API Key 与 DSH Token 独立存放于扩展专属源 IndexedDB `secretStore`，与网页内容脚本物理隔离；绝不读取 `password` 与 `one-time-code` 控件。
- **三版 WCAG AA 主题实时同步**：对齐 `agent-console` 视觉体系内置 **`Antigravity`**（深空星云·默认）、**`Codex`**（极简碳黑·翡翠信号）、**`Claude`**（暖调羊皮·陶土人文）三套完整色彩与字体令牌，支持 `浅色 / 深色 / 跟随系统` 跨五端与 Shadow DOM 实时切换，全组合对比度均通过 WCAG AA（`≥4.56:1`）校准。
- **自动快照与脱敏配置迁移**：内置设置变更自动快照与一键导出脱敏 JSON 备份（自动剥离密钥或按需迁移），固定解压目录覆盖升级即可完整保留个人配置与自定义技能。

---

## 🎯 典型使用场景

| 场景 | 痛点解决与端到端工作流闭环 |
| :--- | :--- |
| **跨系统工单/表单高效流转** | 在旧审批页或邮件页打开工作台「字段搬运」采集来源信息 → 切至目标录入页点选绑定控件 → 预览新旧值差异一键回填 20 个字段（出错可一键整组撤回），彻底告别双窗口手工逐格复制粘贴。 |
| **多标签技术调研与离线识图** | 打开浏览器原生侧栏，同时勾选 3~5 篇参考文档标签页并挂载本地 PDF 规范；遇到架构图或禁复制页面按 `Ctrl/Cmd + J` 本地离线 OCR 识图，一次性生成带结构对比的综合结论。 |
| **线上/前端故障规范化提单** | 开启「故障现场」复现问题，自动捕获点击路径、Console 异常栈与失败接口状态码 → 在预览面板勾选剔除无关项并自动脱敏 URL 敏感参数 → 导出单文件 HTML/Markdown 报告直接附入 Issue。 |
| **浏览器现场联动本机 DSH 修代码** | 侧栏切换至 `DSH Agent` 模式连接本机 `dsh-yunai-gateway` → Agent 请求 `yunai_read_page` 时在侧栏预览确认回传当前报错页正文 → Agent 直接定位本机仓库源码并在侧栏流式汇报修复补丁。 |
| **高频网页操作 `@Skill` 一键自动化** | 在长篇 API 文档页输入 `@提取页面大纲` 或在数据后台输入 `@表格导出`，秒级提取结构化 Markdown/CSV；针对团队内部后台复制内置模板定制专属 `@Skill` 并限定域名白名单安全运行。 |

---

## 🏗️ 系统架构

```mermaid
flowchart LR
    subgraph Surfaces["五端交互层 (Antigravity / Codex / Claude 主题同步)"]
        Content["网页划词浮标 + 页内浮窗<br/>(closed Shadow DOM 样式隔离)"]
        Side["浏览器原生侧栏<br/>(多标签材料 + 图片多模态 + DSH 卡片)"]
        Popup["380px 工具栏启动器<br/>(快捷提问 + 本地/书签/历史速查)"]
        Bench["五合一网页工具工作台<br/>(搬运 · 改写 · 排障 · 监控 · 小问号)"]
        Opts["10 分区配置与诊断中心<br/>(@Skill 在线 IDE · 脱敏备份 · 静态体检)"]
    end

    subgraph Core["MV3 扩展受控内核 (100% 本地优先 · 零遥测)"]
        BG["Background Service Worker<br/>(流式多路复用 · 发送方特权校验 · 定时告警)"]
        Vault[("IndexedDB secretStore<br/>(API Key / Token 物理隔离保险箱)")]
        OCR["Offscreen / Sandbox<br/>(本地 WASM Tesseract 中英 OCR)"]
        Skills["@Skill 执行与调度引擎<br/>(33 个内置技能 + 用户自定义脚本)"]
    end

    subgraph Providers["可插拔 AI 执行层 (按需任选其一)"]
        Direct["标准模型 API 直连<br/>OpenAI 兼容 · Anthropic · Gemini"]
        DSH["DSH Agent 协同网关<br/>dsh-yunai-gateway 0.3.4 (0 npm 依赖)"]
        Custom["自定义 HTTP 流式服务<br/>或可选 Windows Native 桌面桥接"]
    end

    Content <--> BG
    Side <--> BG
    Popup <--> BG
    Bench <--> BG
    Opts <--> BG
    BG <--> Vault
    BG <--> OCR
    BG <--> Skills
    BG --> Direct
    BG <-->|"SSE 逐字流 + 逐次授权 yunai_read_page"| DSH
    BG --> Custom
```

**核心请求与执行流转**：`用户显式触发（划词 / 快捷键 / 侧栏勾选材料 / @Skill / 网页工具）` → `MV3 后台特权发送方校验与上下文预算组装` → `从隔离 secretStore 读取凭据并发起 SSE 流式请求（或本地沙箱执行 Skill / OCR）` → `稳定块冻结实时渲染（含 DSH 提问/读页逐次授权门禁）` → `用户预览确认回填或本地归档会话`。

---

## 🚀 开箱即用快速开始（Human & Agent Friendly）

### 一、明确边界：必要环境 vs 可插拔选配模块

| 维度 | 组件 / 条件 | 是否必需 | 说明 |
| :--- | :--- | :---: | :--- |
| **必要条件** | **Chrome / Edge `>= 135`** | **必须** | 原生支持 Manifest V3、`sidePanel`、`offscreen` 与 `use_dynamic_url` 资源隔离 |
| **必要条件** | **Node.js `>= 20.11`（推荐 `22 LTS`）** | **仅源码构建必须** | 普通用户直接下载 Releases 预构建 ZIP 包即可**免安装 Node.js** 直接加载使用 |
| **必要条件** | **任一 AI 服务来源（四选一）** | **必须** | ① **标准模型 API 直连（默认开箱模式：OpenAI 兼容 / Claude / Gemini）**；② **离线示例模式（零网络、零 Key 体验全流程）**；③ 本机 `dsh-yunai-gateway`；④ 自定义流式 HTTP 接口 |
| **可插拔选配** | **`dsh-yunai-gateway`（`0.3.4`）** | 选配 | 位于 [`integrations/dsh-yunai-gateway`](integrations/dsh-yunai-gateway/README.md)（零第三方 npm 依赖），仅在需联动本机 DSH Agent 与 `yunai_read_page` 时启用 |
| **可插拔选配** | **浏览器 `userScripts` 开关** | 选配 | 33 个内置 `@Skill` 开箱即用；仅在运行用户自行编写的 `browser.js` 自定义脚本时按提示开启 |
| **可插拔选配** | **本地资料夹授权 / `yunai-win`** | 选配 | 按需授权本地文件夹建立纯本地全文检索索引；Windows 桌面 Native Messaging 桥接不安装亦完全独立运行 |

---

### 二、人类用户 3 步接入

#### 路线 A：直接加载预编译 Release 包（普通用户推荐 · 免装 Node.js）

1. 前往 [**GitHub Releases**](https://github.com/wgytcdx/yunai-oss/releases) 下载最新 `yunai-v1.7.3-chrome-mv3.zip`，解压到本地**固定目录**（后续升级直接覆盖该目录即可无感保留全部配置）。
2. 浏览器地址栏打开 `chrome://extensions`（或 `edge://extensions`），开启右上角**开发者模式**，点击**加载已解压的扩展程序**并选中解压后的目录。
3. 打开芋艿 **设置 → AI 服务**，选择 `OpenAI / Anthropic / Gemini` 填入 API Key 与模型名（或先开启「离线示例」零配置体验），即可在任意网页划词、按 `Ctrl/Cmd + K` 唤起对话或打开浏览器侧栏！

#### 路线 B：从源码克隆构建（开发者与二次定制推荐）

```bash
# 1. 克隆公开仓库并安装锁定依赖
git clone https://github.com/wgytcdx/yunai-oss.git && cd yunai-oss
npm ci

# 2. 运行类型检查、全量单元/网关测试、生产构建与 Manifest/体积预算校验
npm run check

# 3. 在 chrome://extensions 开启「开发者模式」→「加载已解压的扩展程序」→ 选择生成的 dist/ 目录
```

---

### 三、智能体一键接入与定制提示词（直接复制粘贴给你的 AI 智能体）

不想手动翻构建命令或手写 `@Skill` 模板？把下面这段提示词直接粘贴给你的 **Claude Code / Codex / Cursor / Antigravity**：

```markdown
请帮我构建并协助定制本地的芋艿（Yunai）浏览器扩展仓库（仓库路径：`<替换为你的本地克隆路径>`）：
1. 先阅读根目录 `llms.txt`、`docs/agent-onboarding.md` 与 `docs/project-built-in-skills.md`，掌握扩展五端架构、安全红线与 `@Skill` 三文件规范；
2. 执行 `npm ci && npm run check` 完成 TypeScript 类型检查、Vitest 单元测试、`dsh-yunai-gateway` 网关测试与 `dist/` 生产构建；
3. 向我汇报构建产物 `dist/` 的加载步骤，并根据我接下来描述的网页自动化或 DSH 联调需求协助我编写专属 `@Skill` 或启动协同网关（严禁在源码、测试或对话中硬编码任何明文 API Key / Token）。
```

> 更多场景提示词（**定制专属网站 `@Skill` 自动化脚本、一键联调本机 `dsh-yunai-gateway` 实时流与受控读页、二次开发合规门禁自检**）详见 **[《开箱接入指南与智能体提示词库》](docs/agent-onboarding.md)**。

---

### 四、测试与构建校验

```bash
# 全链路开发门禁：图标/Skill 生成 + vue-tsc 类型检查 + Vitest 单测 + DSH 网关单测 + 生产构建 + Manifest 与体积预算校验
npm run check

# 开源合规门禁：7 处版本号锁步一致性校验 + 工作区零明文加盐 SHA-256 隐私审计
npm run release:check

# 生成确定性可分发 Chrome / Edge MV3 压缩包（输出至 release-artifacts/）
npm run pack:zip
```

---

## 📂 目录结构与文档索引

```text
yunai/
├── public/                         # Manifest V3 清单、原创几何图标与本地离线 Tesseract OCR 模型资源
├── src/
│   ├── background/                 # MV3 Service Worker（流式多路复用、secretStore 凭据库、离线 OCR 调度、监控与备份）
│   ├── content/                    # 页内 closed Shadow DOM 浮窗、划词六动作浮标、截图圈选层与页面工具桥接
│   ├── popup/                      # 380px 工具栏启动器（快捷提问、多文件挂载、本地/书签/历史三源检索）
│   ├── sidepanel/                  # 浏览器原生侧栏（多标签上下文组装、稳定块流式 Markdown、DSH 交互授权卡）
│   ├── options/                    # 10 分区设置中心（三版主题切换、多模型档案、@Skill 三文件 IDE、静态体检）
│   ├── workbench/                  # 五合一网页工具工作台（字段搬运/改写/排障/监控/小问号）与 19 项能力演示沙箱
│   └── shared/                     # 跨端共享类型、安全 Markdown 渲染器、WCAG AA 主题令牌与纯函数工程模块
├── skills/                         # 33 个内置浏览器 @Skill 源码与 _template 标准脚手架
├── integrations/
│   └── dsh-yunai-gateway/          # 零外部依赖 DSH HTTP/SSE 实时流式与受控读页扩展网关 (v0.3.4)
├── scripts/                        # 图标/技能生成、弹窗无头实测、体积预算、双仓同步与零明文哈希公开审计脚本
├── docs/                           # 专题使用手册、接入提示词库、DSH 协议规范与 @2x 高清实机演示图集
├── llms.txt                        # 面向 LLM 与 AI 编程智能体的结构化上下文速查索引
├── THIRD_PARTY_NOTICES.md          # 第三方开源依赖、Apache-2.0 离线 OCR 模型与双许可选型声明
└── AGENTS.md                       # 项目级 AI 协作规范、7 处版本锁步契约与双仓防脑裂发布准则
```

| 专题文档 | 说明 |
| :--- | :--- |
| [English Documentation (`README.en.md`)](README.en.md) | Full English README covering architecture, 5-piece workflow, quick start, and release highlights |
| [全功能实机演示与产品宣传手册](docs/product-showcase.md) | **直观速览**：6 幕 `@2x` 真实扩展运行高清图集，完整覆盖原生侧栏、启动器、五合一工作台、Skill IDE、三版主题与能力沙箱 |
| [开箱接入指南与智能体提示词库](docs/agent-onboarding.md) | **推荐首读**：必要环境 vs 选配模块边界、3 步接入指南及 **4 段即粘即用 AI 智能体构建/定制提示词** |
| [LLM & Agent 机器索引 (`llms.txt`)](llms.txt) | 面向 AI 编程智能体快速检索的仓库拓扑、五端入口、核心命令与安全边界速查表 |
| [芋艿功能全景使用指南](docs/yunai-plugin-introduction.md) | 对话、资料、网页工具、三模服务切换与日常维护全流程总览 |
| [浏览器原生侧栏与入口协同说明](docs/browser-entry.md) | 页内浮窗、工具栏弹窗与原生 `sidePanel` 的职责分工与草稿无缝接力机制 |
| [多源材料与上下文组装说明](docs/material-context.md) | 多标签正文勾选、本地 `PDF/DOCX/MD` 提取、字数/Token 估算与隐私边界 |
| [五合一网页工具操作指引](docs/page-tools.md) | 状态关注、站点小问号、故障现场录制、页内改写与跨系统字段搬运完整手册 |
| [内置与自定义 `@Skill` 开发规范](docs/project-built-in-skills.md) | 33 个内置技能机制、`skill.json / SKILL.md / browser.js` 三文件契约与域名白名单门禁 |
| [DSH Agent 流式网关接入协议](docs/dsh-integration.md) | SSE 逐字增量流、`dsh-interaction/1` 提问/审批信封与会话生命周期规范 |
| [DSH 受控网页只读工具 (`yunai_read_page`)](docs/dsh-browser-readonly.md) | 用户逐次选页、正文预览核对与 16,000 字符受控回传安全设计 |
| [`dsh-yunai-gateway` 网关部署说明](integrations/dsh-yunai-gateway/README.md) | 零依赖网关配置项、超时心跳参数与独立端口回环联调指南 |
| [配置持久化与跨版本平滑迁移](docs/config-persistence.md) | 同目录覆盖升级、自动本地快照与脱敏 JSON 备份导入导出说明 |
| [19 项工程能力状态与沙箱说明](docs/intranet-features.md) | 各增强模块的真实接入状态（已接入 / 部分接入 / 仅本地演示）与零副作用沙箱说明 |
| [Markdown 渲染格式样例](docs/markdown-preview.md) | 内置安全 Markdown 解析器对嵌套列表、引用、表格、任务清单与文件引用的支持样例 |
| [Windows 桌面协同说明（选配）](docs/windows-cooperation.md) | 可选 Native Messaging 桌面端配对、解绑数据保留与独立运行边界 |
| [开源发布核对与双轨同步规范](docs/open-source-release.md) | 私有开发仓 ↔ 公开只读镜像仓同步机制、零明文哈希隐私审计与上架核对清单 |
| [安全策略与漏洞私密上报 (`SECURITY.md`)](SECURITY.md) | `secretStore` 凭据隔离、表单/脚本安全边界与 GitHub 私密安全上报流程 |
| [贡献指南 (`CONTRIBUTING.md`)](CONTRIBUTING.md) | 本地开发环境、代码/Skill 提交流程与零遥测/零私有耦合红线 |
| [第三方开源许可声明 (`THIRD_PARTY_NOTICES.md`)](THIRD_PARTY_NOTICES.md) | 运行时依赖、内置离线 Tesseract OCR 模型与许可证兼容性清单 |

---

## 🤝 社区与致谢

- **完整开源协议**：本项目基于 [MIT License](./LICENSE) 完整开源（包含 Chrome / Edge MV3 扩展五端交互界面、本地优先后台内核、五合一网页工具工作台、33 个内置浏览器 `@Skill` 与 `dsh-yunai-gateway` 实时流式协同网关全部源码），无未开源模块；内置离线 OCR 模型权重与第三方开源声明详见 [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)。
- **社区认可与致谢**：本项目认可并支持 [LINUX DO](https://linux.do) 社区的开源分享精神，感谢社区与各位佬友提供的技术交流与反馈平台。

---

## Changelog

> 后续每次版本变更均在此处简要记录核心更新；完整历史演进请查阅 [`CHANGELOG.md`](./CHANGELOG.md)。

- **v1.7.3 对标 `agent-console` 全面升级中英双语文档体系、智能体接入提示词库与 LINUX DO 社区致谢**（2026-12-05）
  - **重构中英双语首页与产品宣传手册**：在 `README.md`、`README.en.md` 与 `docs/product-showcase.md` 补齐项目痛点对比、「五位一体」完全体协同拓扑图、五大核心特性分层拆解、典型使用场景闭环表、完整专题文档索引表、行内版本变更摘要以及 **LINUX DO** 社区认可与致谢章节。
  - **新增《开箱接入指南与智能体提示词库》与网关中文包描述**：新增 [`docs/agent-onboarding.md`](docs/agent-onboarding.md)（提供 4 段即粘即用的 AI 智能体构建、专属 `@Skill` 编写与 `dsh-yunai-gateway` 联调提示词），并将 `dsh-yunai-gateway`（`0.3.4`）包描述统一为中文。
- **v1.7.2 云端原生扩展弹窗冒烟测试切换至官方 Chrome for Testing**（2026-12-05）
  - **适配 Chromium 137+ 扩展加载变更**：针对品牌版 `google-chrome` 移除命令行 `--load-extension` 的上游调整，在 GitHub Actions 中通过 `@puppeteer/browsers` 安装官方 Chrome for Testing 执行 MV3 Service Worker 唤醒与 `380px` 弹窗几何实测。
- **v1.7.1 云端 GitHub Actions Ubuntu 24.04 构建与无头测试兼容加固**（2026-12-05）
  - **容器沙箱兼容与自动 Release 分发**：为 `scripts/check-toolbar-popup.mjs` 补齐 Linux 容器 `--no-sandbox` / `--disable-dev-shm-usage` 参数与调试管道错误监听；升级工作流至 `actions/checkout@v6` 与 `actions/setup-node@v6`，支持推送 `v*` 标签自动构建挂载 `yunai-v*-chrome-mv3.zip`。
- **v1.7.0 开源正式版里程碑：零遥测纯净架构、单源双轨防脑裂同步与治理套件闭环**（2026-12-05）
  - **100% 移除事件埋点与私有耦合**：从全端彻底移除第三方统计 SDK 与上报逻辑，清空自定义流式默认专网地址并统一采用标准示例域名，确立纯粹本地优先、零第三方遥测底座。
  - **建立单源双轨发布与零明文哈希门禁**：落地 `scripts/oss-sync.mjs`、`scripts/release-sync.mjs`（7 处版本号锁步强校验）、`scripts/audit-public-history.mjs`（加盐 SHA-256 隐私摘要审计）及 6 幕 `@2x` 实机演示图集与 MIT 治理文件套件。
- **v1.6.15 – v1.6.16 DSH 实时逐字流式输出恢复与存储/并发健壮性加固**（2026-12-01 ~ 12-03）
  - **零延迟逐字流式对话**：`dsh-yunai-gateway` 接入 `agent/assistant-stream` 增量帧与 `TCP_NODELAY` 即时冲刷，支持 `replace` 重试回退与持久消息结算去重；加固 `secretStore` 异常边界、同会话并发保护与本地文档提取体积上限。
- **v1.6.12 – v1.6.14 三版双色 WCAG AA 主题系统、10 分区设置重排与 `secretStore` 凭据隔离**（2026-11-24）
  - **视觉与安全双升级**：新增 `Antigravity`（默认）、`Codex`、`Claude` × `浅色 / 深色 / 跟随系统` 实时同步主题并完成全组合 WCAG AA 对比度校准；落地扩展专属 IndexedDB `secretStore` 凭据物理隔离、页内 `closed` Shadow DOM 挂件与弹窗至原生侧栏草稿无损接力。
