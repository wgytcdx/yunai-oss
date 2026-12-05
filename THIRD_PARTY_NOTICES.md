# 第三方资源与许可证清单

本文件记录公开仓库中由运行依赖、构建工具、离线识别权重和界面资源带入的材料。项目源码、内置浏览器 Skill 与程序化生成的扩展图标均遵循根目录 [MIT 许可证](./LICENSE)，第三方构建与运行时依赖按各自开源许可证处理。

## 一、运行时依赖（`dependencies`）

| 材料 | 版本范围 | 许可证 | 用途与核对入口 |
| --- | --- | --- | --- |
| `vue` | `^3.4.38` | MIT | Popup、SidePanel、Options 与网页工具工作台界面渲染（`package.json`） |
| `markdown-it`（含子依赖） | `^15.0.3` | MIT / BSD-2-Clause | 对话流式 Markdown 解析与安全渲染；完整版权声明见 [`public/licenses/markdown.txt`](./public/licenses/markdown.txt) |
| `lucide-vue-next` | `^0.468.0` | ISC | 扩展设置页、弹窗、侧栏与工作台矢量图标组件（`package.json`） |
| `pdfjs-dist` | `^5.7.284` | Apache-2.0 | 本地 PDF 文档正文解析与上下文提取（`package.json`） |
| `mammoth` | `^1.12.0` | BSD-2-Clause | 本地 `.docx` 文档正文提取（`package.json`） |
| `jszip` | `^3.10.1` | MIT（双许可中选用 MIT） | 上游采用 `MIT OR GPL-3.0-or-later` 双许可，**本项目明确选用 MIT 许可证条款**用于本地文档包解析与扩展 ZIP 打包 |
| `tesseract.js` | `^7.0.0` | Apache-2.0 | 浏览器端本地截图文字识别调度器（`package.json`） |
| `@tesseract.js-data/chi_sim` | `^1.0.0` | Apache-2.0 | 简体中文离线 OCR 语言模型数据（`package.json`） |
| `@tesseract.js-data/eng` | `^1.0.0` | Apache-2.0 | 英文离线 OCR 语言模型数据（`package.json`） |

配套网关 [`integrations/dsh-yunai-gateway`](./integrations/dsh-yunai-gateway) 运行时仅使用 Node.js 内置标准库，零第三方 npm 运行依赖。

## 二、内置离线 OCR 二进制与模型资产

为满足 Chrome Manifest V3 严格内容安全策略（`script-src 'self'`）并确保截图识别 100% 在本机离线完成、零外部 CDN 请求，仓库内置以下开源构建产物：

| 路径 | 来源项目 | 许可证 |
| --- | --- | --- |
| `public/ocr/worker.min.js` | `tesseract.js` | Apache-2.0 |
| `public/ocr/core/tesseract-core-*.wasm(.js)` | `tesseract.js-core` / Tesseract OCR | Apache-2.0 |
| `public/ocr/lang/chi_sim.traineddata.gz` | `tessdata` / `@tesseract.js-data/chi_sim` | Apache-2.0 |
| `public/ocr/lang/eng.traineddata.gz` | `tessdata` / `@tesseract.js-data/eng` | Apache-2.0 |

## 三、开发与构建工具（`devDependencies`，不随扩展产物分发）

| 材料 | 许可证 | 用途 |
| --- | --- | --- |
| `typescript` / `vue-tsc` | Apache-2.0 / MIT | 静态类型检查 |
| `vite` / `@vitejs/plugin-vue` / `esbuild` | MIT | 扩展多页面与内容脚本构建打包 |
| `vitest` / `jsdom` / `fake-indexeddb` | MIT / Apache-2.0 | 单元测试与浏览器存储模拟 |
| `@types/chrome` / `@types/markdown-it` | MIT | DefinitelyTyped 类型声明 |

## 四、图标与演示截图资产

| 路径 | 当前状态 | 许可证 |
| --- | --- | --- |
| `public/icons/yunai-icon-{16,32,48,128}.png` | 由项目内置 [`scripts/generate-icons.mjs`](./scripts/generate-icons.mjs) 纯数学几何函数确定性生成，不含第三方品牌原图或商业设计软件私有素材。 | MIT（本项目原创生成） |
| `public/icons/yunai-icon.svg` | 项目内手写几何矢量图标。 | MIT |
| `public/icons/alarm-clock.svg` | 源自 Lucide 图标库（`lucide-vue-next`）。 | ISC |
| `docs/images/showcase/*.webp` | 基于仓库内中性本地夹具页面（`qa/*.html`）无头渲染导出的实机界面演示图集，已剥离全部 EXIF/XMP 元数据，零个人隐私与受版权保护素材。 | MIT |

> 商标声明：文档与配置界面中提及的 Google Chrome、Microsoft Edge、Chromium、OpenAI、Anthropic、Claude、Google Gemini、WPS 等名称仅用于描述运行环境或兼容接口协议，相关商标归各自权利人所有。
