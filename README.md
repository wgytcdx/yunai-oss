# 芋艿 · Yunai

[![Version](https://img.shields.io/badge/version-v1.7.2-10b981)](./CHANGELOG.md)
[![License](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)
[![Manifest](https://img.shields.io/badge/Chrome%20%2F%20Edge-Manifest%20V3%20(%3E%3D135)-2563eb)](./public/manifest.json)
[![OCR](https://img.shields.io/badge/OCR-100%25%20Local%20Tesseract%20WASM-8b5cf6)](./THIRD_PARTY_NOTICES.md)
[![Telemetry](https://img.shields.io/badge/telemetry-0%20tracking%20%2F%20local--first-f59e0b)](./SECURITY.md)
[![Tests](https://img.shields.io/badge/tests-Vitest%20%2B%20CI-10b981)](./.github/workflows/chrome-extension.yml)
[![LINUX DO](https://img.shields.io/badge/Community-LINUX%20DO-ffb000)](https://linux.do)

**简体中文** | [English](./README.en.md)

面向深度网页阅读、跨系统表单流转、本地离线截图 OCR 与多模型/Agent 协同的**本地优先、零遥测 Chrome / Edge Manifest V3 智能工作台扩展**。

当前版本：**1.7.2** · [实机演示图集](docs/product-showcase.md) · [核心特性](#-核心特性) · [系统架构](#-系统架构) · [快速开始](#-开箱即用快速开始) · [网页工具与 Skill](#-五合一网页工具与-33-项内置-skill) · [安全与隐私](#-安全与隐私边界) · [文档索引](#-目录结构与文档索引) · [社区与致谢](#-社区与致谢) · [版本记录](CHANGELOG.md)

---

## 🖼️ 全功能实机演示概览（[查看完整 6 幕 `@2x` 产品宣传手册 →](docs/product-showcase.md)）

| 原生浏览器侧栏（多标签上下文 + DSH 实时流） | 五合一网页工具工作台（字段搬运 / 页内改写 / 排障） |
| :---: | :---: |
| ![浏览器侧栏实机截图](docs/images/showcase/01-sidepanel-chat.webp) | ![网页工具工作台实机截图](docs/images/showcase/03-workbench-tools.webp) |
| **33 个内置 `@Skill` 与三文件在线编辑器（Codex 深色）** | **三版主题系统 × 多通道 AI 服务中心（Claude 浅色）** |
| ![Skill 在线编辑器](docs/images/showcase/04-skill-studio.webp) | ![AI 服务与主题配置](docs/images/showcase/05-ai-services-themes.webp) |

---

## ✨ 核心特性

1. **多入口无缝对话体验**：支持网页**划词六动作**（解释 / 总结 / 翻译 / 扩写 / 缩写 / 自定义）、**页内 `closed` Shadow DOM 浮窗/侧栏**、**380px 工具栏快捷启动器**与**浏览器原生 `sidePanel`**，支持草稿与多文件上下文跨入口一键接力。
2. **可控的多源材料与 100% 本地离线 OCR**：主动勾选多标签页正文、解析本地 `PDF / DOCX / TXT / MD` 文档（自动展示字数与 Token 粗估），并在本机 WASM 沙箱内通过内置 Tesseract 完成中英双语圈选截图识别，原始截图绝不外发。
3. **五合一网页就地生产力工作台**：内置**跨系统字段搬运**（预览差异回填 + 整组撤回）、**页内输入框逐处改写**、**故障现场录制与脱敏报告导出**、**页面区域状态关注提醒**与**站点控件就地小问号**。
4. **33 个内置浏览器 `@Skill` 与在线 IDE**：在对话框输入 `@` 即可调用页面大纲、表格导出、代码块汇总、链接巡检、番茄轻提醒等 33 项技能；支持在设置页复制修改 `skill.json / SKILL.md / browser.js` 保存为个人技能。
5. **三模可插拔 AI 通道 + 三版双色主题**：开箱直连 **OpenAI 兼容 / Anthropic Claude / Google Gemini** 标准接口，可选接入本地 **DSH Agent**（含实时逐字流式、提问/授权交互卡片与受控 `yunai_read_page`）或团队**自定义流式 HTTP 服务**；内置 `Antigravity`、`Codex`、`Claude` 三套高对比度明暗主题。
6. **纯粹本地优先与安全隔离**：**零第三方统计 SDK、零行为埋点**；API Key 与 Token 独立加密存放于扩展专属源 IndexedDB `secretStore`，与网页内容脚本物理隔离；提供自动配置快照与脱敏导入导出备份。

---

## 🏗️ 系统架构

```mermaid
flowchart LR
    subgraph Surfaces["五端交互层 (Antigravity / Codex / Claude 主题同步)"]
        Content["网页划词浮标 + 页内浮窗 (closed Shadow DOM)"]
        Side["原生浏览器侧栏 (多标签材料 + 图片理解)"]
        Popup["工具栏启动器 (快捷提问 + 本地/书签/历史检索)"]
        Bench["网页工具工作台 (改写 · 搬运 · 监控 · 排障 · 小问号)"]
        Opts["配置与诊断中心 (@Skill IDE · 脱敏备份 · 静态体检)"]
    end

    subgraph Core["MV3 扩展受控内核 (本地零遥测)"]
        BG["Background Service Worker (流式多路复用 · 权限门禁)"]
        Vault[("IndexedDB secretStore (API Key / Token 隔离保险箱)")]
        OCR["Offscreen / Sandbox 本地 WASM Tesseract OCR"]
        Skills["33+ 内置与用户 @Skill 执行引擎"]
    end

    subgraph Providers["可插拔 AI 服务层 (按需任选其一)"]
        Direct["标准模型 API 直连 (OpenAI / Anthropic / Gemini)"]
        DSH["DSH Agent 协同网关 (dsh-yunai-gateway 0.3.3)"]
        Custom["自定义 HTTP 流式服务 / Windows 桌面桥接"]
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
    BG <-->|"SSE 实时流 + yunai_read_page"| DSH
    BG --> Custom
```

---

## 🚀 开箱即用快速开始

### 一、明确边界：必要环境 vs 可插拔选配模块

| 维度 | 组件 | 是否必需 | 说明 |
| :--- | :--- | :---: | :--- |
| **必要条件** | **Chrome / Edge `>= 135`** | **必须** | 支持 Manifest V3、`sidePanel`、`offscreen` 与动态资源隔离 |
| **必要条件** | **任一模型 API（或离线体验模式）** | **必须** | 默认处于「模型 API」模式，填入任意 OpenAI 兼容、Claude 或 Gemini API Key 即可完整运行；开启「离线示例」则无需任何网络即可体验全套交互 |
| **可插拔选配** | **`dsh-yunai-gateway`（`0.3.3`）** | 选配 | 源码位于 [`integrations/dsh-yunai-gateway`](integrations/dsh-yunai-gateway/README.md)，仅在希望连接本机/内网 DSH Agent 与 `yunai_read_page` 只读页面工具时部署 |
| **可插拔选配** | **自定义企业流式 HTTP 服务** | 选配 | 供团队对接内部自建 POST 流式网关，默认留空不影响常规使用 |
| **可插拔选配** | **Windows 桌面协同（`yunai-win`）** | 选配 | 高级维护区的可选 Native Messaging 桌面端桥接，未安装时扩展完全独立工作 |

---

### 二、3 步安装与启用

#### 方式 A：直接加载预编译 Release 包（普通用户推荐，免装 Node.js）

1. 前往本仓库 **Releases** 页面下载最新 `yunai-v1.7.2-chrome-mv3.zip` 并解压到本地固定目录（保持目录位置不变以便后续平滑升级保留配置）。
2. 在浏览器地址栏打开 `chrome://extensions`（或 `edge://extensions`），开启右上角**开发者模式**，点击**加载已解压的扩展程序**并选择解压目录。
3. 打开芋艿**设置 → AI 服务**，选择 `OpenAI / Anthropic / Gemini` 填入 API Key 与模型名称，即可在任意网页划词、按 `Ctrl/Cmd + K` 对话或打开侧栏使用。

#### 方式 B：从源码构建与验证（开发者推荐）

```bash
git clone https://github.com/wgytcdx/yunai-oss.git
cd yunai-oss
npm ci
npm run check
```

校验全绿后，构建产物位于 `dist/` 目录，在 `chrome://extensions` 开启开发者模式并加载 `dist/` 即可。本地开发预览可运行 `npm run dev`。

---

## 🧰 五合一网页工具与 33 项内置 `@Skill`

| 模块 | 核心能力 | 入口与详细文档 |
| :--- | :--- | :--- |
| **AI 对话与侧栏** | 划词六动作、多轮追问、多标签页正文选取、本地图片多模态输入、历史搜索收藏与导出 | 划词浮标、`Ctrl/Cmd+K`、浏览器侧栏 · [侧栏说明](docs/browser-entry.md) · [材料范围](docs/material-context.md) |
| **本地截图 OCR** | 当前可见区域拖拽圈选，本机 WASM Tesseract 中英双语识别 | `Ctrl/Cmd+J`、弹窗相机按钮 |
| **五合一网页工作台** | **状态关注**（变化提醒）、**站点小问号**（控件气泡说明包）、**故障现场**（录制与报告导出）、**页内改写**（逐处采纳/撤回）、**字段搬运**（跨页映射回填/撤回） | 弹窗 → 网页工具 · [网页工具指引](docs/page-tools.md) |
| **33 项浏览器 `@Skill`** | 对话框输入 `@` 直接调用内置页面技能；支持复制编辑 `skill.json / SKILL.md / browser.js` 与域名白名单 | 对话输入 `@`、设置 → 技能库 · [Skill 开发规范](docs/project-built-in-skills.md) |
| **DSH Agent 协同** | 实时流式输出、工具过程折叠、提问/审批交互卡片、用户逐次预览授权的 `yunai_read_page` | 设置 → AI 服务 → DSH Agent · [DSH 协议](docs/dsh-integration.md) · [只读工具](docs/dsh-browser-readonly.md) |
| **配置备份与能力目录** | 自动本地快照、脱敏 JSON 导入导出、19 项工程模块状态与沙箱演示、Windows 配对 | 设置 → 配置备份 / 高级与维护 · [配置迁移](docs/config-persistence.md) · [能力状态表](docs/intranet-features.md) · [Windows 协同](docs/windows-cooperation.md) |

---

## 🔒 安全与隐私边界

- **零遥测与按需读取**：不含任何第三方统计代码或遥测埋点；不会自动上传浏览历史或书签，网页正文仅在你点击总结、划词或确认发送材料时发往你所配置的模型端点。
- **凭据物理隔离**：API Key 与 DSH Token 保存在扩展专属 IndexedDB `secretStore`，内容脚本与第三方网页无法读取；请求日志默认关闭，展示与导出时自动隐藏敏感 URL 参数与凭据头。
- **表单与脚本安全**：绝不读取 `password` 与 `one-time-code` 字段；页内改写与字段搬运**只回填文本、绝不自动点击业务提交**；自定义用户脚本需浏览器显式开启 `userScripts` 权限并经运行前确认。详见 [安全策略 (`SECURITY.md`)](SECURITY.md)。

---

## 📂 目录结构与文档索引

```text
.
├── public/                     # Manifest V3 清单、原创几何图标与本地离线 Tesseract OCR 资源
├── src/
│   ├── background/             # MV3 Service Worker（流式调度、凭据库、离线 OCR、监控与备份）
│   ├── content/                # 页内隔离 Shadow DOM 浮窗、划词工具条、frameBridge 与网页挂件
│   ├── popup/                  # 工具栏 380px 启动器（提问、三源检索、历史入口）
│   ├── sidepanel/              # 浏览器原生侧栏（多标签上下文、流式 Markdown、DSH 交互卡）
│   ├── options/                # 10 分区配置中心、@Skill 在线 IDE 与静态系统诊断
│   ├── workbench/              # 五合一网页工具工作台与 19 项能力增强沙箱
│   └── shared/                 # 跨端共享状态、安全 Markdown 解析、主题 Token 与纯函数模块
├── skills/                     # 33 个内置浏览器 Skill 源码与 _template 模板
├── integrations/
│   └── dsh-yunai-gateway/      # 零外部依赖 DSH HTTP/SSE 扩展协同网关 (v0.3.3)
├── scripts/                    # 图标/技能生成、构建体积校验、双仓同步与零明文哈希公开审计脚本
├── docs/                       # 专题使用指南、协议规范与高清实机演示图集
├── llms.txt                    # 面向 LLM 与 AI 编程智能体的结构化上下文索引
├── THIRD_PARTY_NOTICES.md      # 第三方开源依赖、离线 OCR 模型与双许可选型声明
└── CHANGELOG.md                # 完整版本演进记录
```

---

## 🤝 社区与致谢

- 感谢 **[LINUX DO](https://linux.do)** 社区在 AI 研发工作流、浏览器自动化与本地优先工程实践上的真诚分享与持续启发。
- 欢迎通过 Issue 反馈问题或参阅 [`CONTRIBUTING.md`](CONTRIBUTING.md) 提交 Pull Request 与实用浏览器 `@Skill`！

---

## 📄 许可证

本项目基于 [MIT License](./LICENSE) 开源；内置离线 OCR 权重与第三方依赖许可证详见 [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)。
