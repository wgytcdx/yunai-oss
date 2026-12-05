# 开源发布核对（Production OSS Edition）

## 双轨仓库同步架构

本项目采用**「本地私有开发主仓（`yunai`） ↔ 开源生产发布仓（`../yunai-oss`）」同源单代码库双轨架构**：

1. **同源单代码库**：Chrome / Edge Manifest V3 扩展核心（`src/`）、33 个内置浏览器 Skill（`skills/`）与可选 DSH 协同网关（`integrations/dsh-yunai-gateway/`）在开发版与开源发布版之间保持 100% 同一套架构源码。
2. **零遥测开箱即用**：代码库不含任何第三方事件埋点或隐式上报；首次加载默认采用标准模型 API 直连模式（OpenAI 兼容 / Anthropic / Google Gemini），无需部署任何私有网关即可完整使用。
3. **一键增量同步与门禁审计**：在开发主仓完成迭代后执行以下命令，即可自动过滤内部草稿（`.ossignore`）、复现确定性 MIT 几何图标并完成全量 Git 历史合规校验：

```bash
npm run release:sync
node scripts/audit-public-history.mjs --repo ../yunai-oss
```

## 当前发布基线状态

- **当前版本**：`v1.7.2`（同步自开发主干 `463c823`）
- **公开历史审计（`audit-public-history.mjs`）**：`PASSED (ok: true, findings: 0)`
- **第三方许可证与图标合规**：`PASSED`（图标由 `scripts/generate-icons.mjs` 原创确定性生成，详见 `THIRD_PARTY_NOTICES.md`）

## 公开上架门禁核对清单

- [x] 历史统计埋点模块已 100% 移除，默认零日志、零遥测
- [x] 历史专网默认地址与本机路径已清零，新装默认直连标准模型 API
- [x] 公开仓库全量 Git 历史（含全部 Blob 与 Commit 元数据）审计通过
- [x] `THIRD_PARTY_NOTICES.md` 第三方依赖、离线 OCR 模型与双许可选型声明齐全
- [x] `LICENSE`、`SECURITY.md`、`CONTRIBUTING.md`、`CODE_OF_CONDUCT.md`、中英双语 `README` 与 `llms.txt` 已补齐
