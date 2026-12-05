# 安全策略

芋艿（yunai）是一款本地优先的 Chrome / Edge Manifest V3 浏览器扩展，API Key、DSH 网关令牌、本地对话记录、文件夹索引和站点配置均保存在用户本机浏览器存储中。请勿在 Issue、Pull Request、截图或公开日志中发布真实密钥、内网地址或含敏感业务数据的备份文件。

## 安全边界设计

- **零第三方遥测与埋点**：代码库不含任何第三方统计 SDK、行为埋点或隐式后台外联；网页正文与选区仅在用户主动触发任务时发送至用户自行配置的 AI 端点。
- **凭据保险箱隔离（`secretStore`）**：OpenAI / Anthropic / Gemini API Key 与 DSH Bearer Token 保存在扩展专属源（`chrome-extension://`）的 IndexedDB 凭据库中，从内容脚本可读的 `chrome.storage.local` 物理剥离。
- **内容脚本与页面隔离**：页内浮窗与网页工具挂件运行于 `closed` Shadow DOM，严格校验 `event.isTrusted`、特权消息发送方身份及动态资源 URL（`use_dynamic_url: true`），并主动跳过 `password` 与 `one-time-code` 输入框。
- **自定义脚本确认门禁**：导入或运行涉及页面展开、外部图片加载与用户自定义 `userScripts` 的浏览器 Skill 前，均强制要求用户显式确认且遵守站点排除列表。

## 报告安全问题

请通过 GitHub 仓库的 **Security → Advisories → Report a vulnerability** 提交私密漏洞报告。报告建议包含：

- 受影响的版本号、提交 SHA 或文件路径
- 最小可复现步骤或复现页面样例
- 潜在影响范围（如跨上下文凭据读取、特权消息绕过、XSS、任意脚本注入或敏感信息泄露）
- 建议的修复方案或临时缓解措施（如有）

在没有私密报告入口的情况下，请先通过 GitHub 主页联系维护者，切勿在修复发布前公开披露可利用细节，也请勿使用真实业务系统或他人账号验证漏洞。

## 凭据与配置备份注意事项

- 在「设置 → 配置备份」导出 JSON 时，默认会将所有密钥脱敏为占位符；若手动勾选「包含服务凭据」，导出文件将包含明文密钥，请妥善保管并严禁上传至公开仓库或 Issue。
- 一旦发现真实凭据误入 Git 历史，应立即在对应模型平台或网关侧吊销并轮换密钥，随后按 [`docs/open-source-release.md`](./docs/open-source-release.md) 执行公开历史合规审计。

## 支持范围

安全更新优先覆盖当前最新主干版本（`1.7.x`）。浏览器内核、第三方模型 API 网关、上游 npm 包或操作系统环境自身的安全漏洞请同步向对应上游项目报告。
