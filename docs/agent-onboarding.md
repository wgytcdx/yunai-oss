# 开箱接入指南与智能体提示词库（Human & Agent Onboarding）

本文档同时面向 **人类使用者/开发者** 与 **AI 编程智能体（Claude Code / Codex / Cursor / Antigravity / OpenClaw）** 设计：人类用户可按 3 步在 30 秒内完成扩展启用，也可直接复制文末的 **提示词卡片** 粘贴给自己的智能体，由智能体自动完成源码构建校验、定制专属网站 `@Skill` 自动化脚本或联调本机 `dsh-yunai-gateway` 协同网关。

[![返回首页](../README.md)](../README.md) · [产品宣传手册](./product-showcase.md) · [网页工具指引](./page-tools.md) · [内置 Skill 开发](./project-built-in-skills.md) · [DSH 协同协议](./dsh-integration.md)

---

## 一、必要环境与选配组件边界（Prerequisites vs Optional）

在安装或构建前，请先明确芋艿（Yunai）的 **硬性必要条件** 与 **可插拔选配模块**——**所有选配模块在未安装/未配置时均不会阻塞主流程运行**。

### 1. 必须环境与必要条件（Required）

| 检查项 | 最低要求 | 作用说明 | 快速自检方式 |
| :--- | :--- | :--- | :--- |
| **Chromium 内核浏览器** | Chrome / Edge `>= 135` | 运行 Manifest V3 Service Worker、原生 `sidePanel`、本地 OCR `offscreen` 文档与动态资源隔离 | 浏览器访问 `chrome://version` |
| **Node.js 运行时** | `>= 20.11`（推荐 `22 LTS`） | **仅从源码构建与跑单测时需要**；普通用户直接下载 Releases 预构建 ZIP 包无需安装 Node.js | `node -v && npm -v` |
| **至少 1 种 AI 服务来源** | 四选一即可（见下） | 扩展默认处于标准「模型 API」模式，任选一种来源即可跑通对话、总结与改写 | 设置 → 高级与维护 → 系统诊断 |

> **四种 AI 服务来源（满足任意一种即可开箱体验）**：
> 1. **标准模型 API 直连（最推荐 · 默认模式）**：在「设置 → AI 服务 → 模型 API」填入任意 OpenAI 兼容（含本地 Ollama / vLLM / Magpie 网关）、Anthropic Claude 或 Google Gemini 接口与 API Key。
> 2. **离线示例模式（零配置 · 零网络）**：在未配置 Key 时开启「离线示例」，无需任何外部网络即可完整走通划词、侧栏、网页工具与本地 OCR 界面链路。
> 3. **本机 DSH Agent 协同（进阶研发推荐）**：启动仓库内置零依赖网关 `integrations/dsh-yunai-gateway`，在浏览器侧栏直连本机编码智能体并支持逐次授权读取网页正文。
> 4. **自定义流式 HTTP 服务（团队可选）**：对接团队内部自建的标准 POST 流式问答网关。

### 2. 可插拔选配模块（Optional — 不配即自动静默跳过）

| 模块 | 默认行为（未配置时） | 何时按需开启 |
| :--- | :--- | :--- |
| **`dsh-yunai-gateway` (`0.3.4`)** | 不启动，扩展直连模型 API 独立工作 | 需要让本机 DSH Agent 与浏览器侧栏实时流式对话或调用 `yunai_read_page` 协同排障时部署 |
| **浏览器 `userScripts` 权限** | 33 个内置 `@Skill` 直接可用，无需开启 | 需要在线编写并在目标页面运行自定义 `browser.js` 用户脚本时，按界面指引在扩展详情页打开开关 |
| **本地文件夹检索授权** | 弹窗仅检索已挂载文件、书签与历史（纯本地） | 需要在弹窗「找资料」中毫秒级全文检索本地 Markdown/PDF/Word 资料库时按需授权目录 |
| **Windows 桌面协同（`yunai-win`）** | 关闭，所有能力由浏览器扩展独立承载 | 特定桌面 Native Messaging 协同场景下在「高级与维护」配对 |

### 3. 从「最小可运行」到「五位一体完全体工作流」

> [!TIP]
> **如何真正发挥芋艿的最大生产力价值？**  
> 最小环境让你在 30 秒内零门槛拥有一个干净零遥测的划词与侧栏助手；而在日常主力研发与高频网页流转中，强烈推荐逐步组合 **「五端无缝入口 + 多源材料与本地离线 OCR + 五合一网页工作台与 33 项 `@Skill` + 多模型/Magpie 聚合路由 + `dsh-yunai-gateway` 本机代码库协同」** 五位一体形态。详见 [《全功能实机演示与产品宣传手册》](./product-showcase.md)。

---

## 二、人类用户 3 步快速接入

### 路线 A：免构建加载预编译包（30 秒开箱）

1. 从 [GitHub Releases](https://github.com/wgytcdx/yunai-oss/releases) 下载最新 `yunai-v1.7.3-chrome-mv3.zip` 并解压至本地固定目录（如 `~/Extensions/yunai`）。
2. 打开 `chrome://extensions`（或 `edge://extensions`），开启右上角**开发者模式**，点击**加载已解压的扩展程序**并选择该目录。
3. 点击浏览器工具栏芋艿图标 → 右上角**设置** → 在 **AI 服务** 中填入 API Key 保存（或在 **常规** 中切换 `Antigravity / Codex / Claude` 主题），即可在任意网页划词或按 `Ctrl/Cmd + K` 开始使用。

### 路线 B：从源码构建与开发调试

```bash
# 1. 克隆仓库并安装锁定依赖
git clone https://github.com/wgytcdx/yunai-oss.git
cd yunai-oss
npm ci

# 2. 执行全链路校验与生产构建（生成 dist/ 目录）
npm run check

# 3. 在 chrome://extensions 加载 dist/ 目录；修改源码后重跑 npm run build 并在扩展卡片点刷新即可
```

---

## 三、即粘即用：给智能体的标准提示词卡片（Copy-Paste Prompts）

你可以直接复制以下任意一段提示词发送给你正在使用的本地编程智能体（把路径替换为你克隆的实际目录即可）。

### 提示词 1：让本地编程智能体自动完成源码构建、全量校验与打包

> 适用对象：Claude Code、Codex、Cursor、Antigravity 等具备终端工具的智能体。

```markdown
请帮我校验并构建本地的芋艿（Yunai）Chrome/Edge 扩展仓库（路径：`/Users/example/yunai-oss`）：
1. 先阅读根目录 `llms.txt` 与 `README.md`，了解工程目录与校验脚本；
2. 执行 `npm ci && npm run check && npm run pack:zip`，依次完成图标/Skill 生成、TypeScript 类型检查、Vitest 单元测试、`dsh-yunai-gateway` 测试、MV3 生产构建、Manifest 完整性与体积预算检查；
3. 用简明列表向我汇报：① 构建产物 `dist/` 与 `release-artifacts/` ZIP 包路径；② 在 Chrome / Edge 加载扩展的具体步骤；③ 如何通过「设置 → 高级与维护 → 系统诊断」确认配置就绪。
```

### 提示词 2：让智能体为你的高频业务网站定制专属 `@Skill` 自动化脚本

> 适用对象：希望为内部后台、文档站、工单系统或数据看板快速生成可一键 `@调用` 的浏览器技能。

```markdown
请参考本地芋艿仓库（路径：`/Users/example/yunai-oss`）中的 `docs/project-built-in-skills.md` 与 `skills/_template/`，帮我编写一个新的浏览器 `@Skill`：
- 目标网站匹配规则（`allowedMatches`）：`<填入目标域名模式，例如 https://*.example.com/*>`
- 技能目标：`<描述你想自动提取、检查或整理的页面内容，例如：提取当前工单页的关键字段并整理为 Markdown 表格>`
请严格遵守芋艿的三文件契约与安全边界：
1. 输出完整的 `skill.json`、`SKILL.md` 与 `browser.js`（严禁读取 `password` 或 `one-time-code` 字段，严禁自动点击业务表单提交按钮）；
2. 若希望直接合入本地源码构建，请放到 `skills/<skill-id>/` 下并运行 `npm run generate-skills && npm test` 验证通过；同时告诉我如何在「设置 → 技能库」中直接在线粘贴导入使用。
```

### 提示词 3：让智能体协助部署并联调本机 `dsh-yunai-gateway` 协同网关

> 适用对象：本机运行 DSH 主机，希望在浏览器侧栏实现实时逐字流式对话与受控页面只读（`yunai_read_page`）。

```markdown
请阅读本地芋艿仓库（路径：`/Users/example/yunai-oss`）中的 `integrations/dsh-yunai-gateway/README.md`、`docs/dsh-integration.md` 与 `docs/dsh-browser-readonly.md`：
1. 先执行 `npm run test:gateway` 确认本机网关协议、SSE 实时流与 `yunai_read_page` 单元测试全部通过；
2. 向我说明如何在本机 DSH 配置中挂载 `integrations/dsh-yunai-gateway`（包含 `standalonePort`、`allowExtensionOrigins`、`timeoutMs: 3600000` 与 `browserReadEnabled` 的推荐安全配置，使用随机高强度 Token 占位符，切勿在对话中打印真实密钥）；
3. 给出启动后检查 `/yunai/health` 以及在芋艿「设置 → AI 服务 → DSH Agent」中点击「连接测试」的联调核对清单。
```

### 提示词 4：二次开发与提交前的开源合规自检（Contributors 专用）

> 适用对象：准备向仓库提交 Pull Request 或在私有开发仓与公开镜像仓之间执行发布同步。

```markdown
我在本地芋艿仓库（路径：`/Users/example/yunai-oss`）完成了功能修改，请帮我执行提交前的全套质量与隐私合规门禁：
1. 阅读 `CONTRIBUTING.md` 与 `SECURITY.md`，核对本次改动未引入任何第三方遥测/统计 SDK、未硬编码真实 API Key / 内网地址 / 本机绝对路径（如 `/Users/<username>/`），且未破坏 `secretStore` 凭据隔离；
2. 若涉及版本更新，确认 `package.json`、`package-lock.json`、`public/manifest.json`、`README.md`、`README.en.md` 与 `CHANGELOG.md` 版本号已锁步对齐；
3. 运行 `npm run check && npm run release:check`，确认全部单测、构建体积预算与零明文哈希公开审计（`ok: true`）均通过后再向我汇报改动摘要。
```
