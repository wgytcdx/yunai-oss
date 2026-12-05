# 贡献指南

感谢参与芋艿（yunai）开源共建！提交代码或新浏览器 Skill 前，请先阅读 [`README.md`](./README.md) 与 [`AGENTS.md`](./AGENTS.md)，了解项目架构边界、版本锁步规范与测试门禁要求。

## 开发环境要求

- **Node.js**：`>= 20.11`（推荐使用 **Node.js 22 LTS**）
- **浏览器**：Google Chrome 或 Microsoft Edge `>= 135`（支持 Manifest V3、`sidePanel` 与 `offscreen` API）

## 快速开始本地开发

```bash
git clone https://github.com/wgytcdx/yunai-oss.git
cd yunai-oss
npm ci
npm run check
```

`npm run check` 会依次执行：
1. 内置 33 个浏览器 Skill 注册表生成与 TypeScript 严格类型检查（`npm run type-check`）
2. 扩展全量 Vitest 单元测试（`npm test`）
3. 配套 DSH 网关协议与隔离测试（`npm run test:gateway`）
4. 生产环境扩展构建、Manifest 引用完整性与包体积预算门禁（`npm run build && npm run check:manifest && npm run check:size`）

在浏览器中实机调试：打开 `chrome://extensions`（或 `edge://extensions`），开启右上角**开发者模式**，点击**加载已解压的扩展程序**并选择构建生成的 `dist/` 目录。

## 新增或修改内置浏览器 Skill

1. 参考 [`skills/_template`](./skills/_template) 与 [`docs/project-built-in-skills.md`](./docs/project-built-in-skills.md) 创建 `skill.json`、`SKILL.md` 和 `browser.js`。
2. 涉及修改页面结构、触发网络资源加载或读取敏感属性的操作，必须在 `skill.json` 中声明确认门禁并遵守站点排除规则。
3. 运行 `npm run generate-skills && npm test` 更新注册表并补充回归测试。

## 提交与 Pull Request 规范

1. 从最新 `main` 分支切出语义清晰的主题分支（如 `feat/...`、`fix/...`、`docs/...`）。
2. 保持改动聚焦，严格遵守 TypeScript `strict`、`noUnusedLocals` 与现有 Vue 3 / CSS Token 设计规范。
3. 引入新的运行时依赖或静态资产前，必须先评估包体预算（`scripts/check-build-size.mjs`）与开源许可证兼容性，并同步更新 [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md)。
4. 严禁在源码、单测夹具、文档或截图中写入真实 API Key、内网专有 IP/域名、个人系统路径（如 `/Users/<username>/`）或真实个人邮箱。
5. 提交前请运行公开合规与版本一致性门禁：

```bash
npm run check
npm run release:check
```

## Pull Request 描述模板

请在 PR 描述中简要说明：

- **变更背景与目标**：解决了什么问题或新增了什么用户可见能力
- **涉及模块**：`background` / `content` / `popup` / `sidepanel` / `options` / `workbench` / `skills` / `dsh-yunai-gateway`
- **验证记录**：已执行的自动化检查命令与浏览器实装验证结果
- **兼容性与安全影响**：是否涉及存储结构迁移、权限变更或配置备份兼容
