# 项目协作规则（芋艿 / yunai — 所有 AI 智能体与开发者必读）

## 一、双目录同源架构与防脑裂发布闭环规范（Mandatory Dual-Repo SOP）

本机对标 `agent-console` 采用 **「唯一私有开发主仓（`yunai`） → 自动生成只读开源镜像仓（`../yunai-oss`）」** 同源双轨制。**任何接手本项目的 AI 智能体（Antigravity / Claude Code / Codex / Cursor）与开发者均须严格遵守以下铁律**：

1. **严禁在 `yunai-oss` 直接改代码或手动提交（物理防脑裂锁）**：
   - 若当前工作目录名为 `yunai-oss` 且同级存在 `../yunai`：**该目录是 100% 由脚本生成的只读发布镜像**（已挂载 `.git/hooks/pre-commit` 物理拦截手动提交）。请立即切回 `../yunai` 开展一切需求开发、缺陷修复与文档调整。
   - 任何只应保留在私有开发主仓的内部走查草稿或视频渲染工程，统一登记在 `yunai/.ossignore` 中，切勿到镜像仓手动删改文件。

2. **版本号递增 7 处锁步契约（由 `src/shared/releaseConsistency.test.ts` 与 `release-sync.mjs` 自动强校验）**：
   - 后续对本仓库进行**每一次**代码、样式、配置或功能调整后，完成构建与提交前，必须在**同一次提交**中同步递增并对齐以下位置（默认递增补丁号，如 `1.7.0` → `1.7.1`，除非用户明确指定次/主版本）：
     1) `package.json`：更新 `"version"` 字段。
     2) `package-lock.json`：同步更新顶层 `"version"` 与 `packages[""].version`。
     3) `public/manifest.json`：同步更新 `"version"` 字段。
     4) `README.md`：同步更新顶部 `version-vX.Y.Z` 徽章与「当前版本：**vX.Y.Z**」。
     5) `README.en.md`：同步更新顶部 `version-vX.Y.Z` 徽章。
     6) `CHANGELOG.md`：在顶部新增对应版本条目（`## <version> - YYYY-MM-DD`）并简要记录本轮变更。
     7) 若修改了 `integrations/dsh-yunai-gateway/`，同步对齐其 `package.json` 版本号与 `README.md` 标题版本。

3. **标准验证与一键双仓同步收尾命令（杜绝人工多步遗漏）**：
   - 提交前执行全链路校验：
     ```bash
     npm run check && npm run release:check
     ```
     确保类型检查、扩展与网关单测（含 7 处版本锁步与工作区公开隐私审计）、生产构建、`dist/manifest.json` 完整性与体积预算全部通过。
   - 完成本地 `git commit` 后（除非用户单次明确要求做临时分支隔离或暂不推送），**统一执行一条收尾命令**：
     ```bash
     npm run release:sync
     ```
     该命令将按固定顺序自动闭环：
     1) 复核 7 处版本号锁步与工作区公开隐私/密钥审计；
     2) 确认 `yunai` 工作区无遗漏未提交改动；
     3) 将私有开发主仓推送至 `origin/master`（`wgytcdx/yunai`）；
     4) 调用 `scripts/oss-sync.mjs` 增量同步 `../yunai-oss`（过滤 `.ossignore`、确定性生成 MIT 几何图标、刷新只读钩子、执行全量 Git 历史与加盐哈希隐私门禁审计，并自动推送至公开仓库 `wgytcdx/yunai-oss` 的 `origin/main`）。

---

## 二、安全与隐私红线

1. **零遥测承诺**：严禁引入任何第三方统计埋点 SDK 或隐式网络上报逻辑。
2. **零私有耦合**：源码、单测夹具、文档与截图中严禁写入真实 API Key / Bearer Token、企业专网 IP 或内部域名、开发者本机绝对路径（如 `/Users/<realuser>/`）或真实个人邮箱；提交前与 CI 均会由 `scripts/audit-public-history.mjs` 自动拦截。
3. **Git 安全边界**：仅执行常规快进推送，除非用户单次明确指示，否则严禁使用 `--force`、`--force-with-lease`、`--amend` 或 `--no-verify`。
