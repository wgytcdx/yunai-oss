# DSH 浏览器只读工具

`yunai_read_page` 让 DSH 请求一份经过用户确认的网页正文。扩展和配套网关均默认关闭该能力，启用后每次调用仍需单独确认。

## 使用

1. 部署本仓库的 `integrations/dsh-yunai-gateway` 0.3.0，设置 `browserReadEnabled: true`。
2. 在扩展设置 → AI 服务 → DSH Agent 中开启“允许 DSH 请求读取页面”。
3. 在 DSH 对话中提出需要网页材料的问题。模型调用 `yunai_read_page` 后，扩展显示读取请求卡片。
4. 点击“选择页面”，选择目标并点击“预览正文”。核对来源、正文和截断提示后，点击“发送本次正文给 DSH”；也可拒绝。
5. DSH 收到这次读取结果后继续当前任务。

页内助手只能读取其所在页面，避免向宿主网页展示其他标签页材料。原生侧栏等扩展页面可以选择当前窗口中的 HTTP/HTTPS 页面。被排除的站点、正在跳转的页面和浏览器内部页面不进入可选列表。

正文上限为 16000 字符，超出会标注截断。采集范围为顶层页面的可读文字；表单、输入框、可编辑区域、内嵌页面和画布不进入正文。来源只保留协议、主机和路径，移除账号、查询参数及片段。预览保存在浏览器内存中，确认后才发给已配置的 DSH 网关及其模型。

## 配套网关部署

源码目录同时包含原有 HTTP/SSE 对话接口与新增读取工具，无额外 npm 依赖。DSH 主机需提供 `sessionController`、`webServer` 和 `tools` 服务；本轮依据现有网关 0.2.0 和本机 DSH 插件的 `tools.register` 接口接入。

在仓库中运行：

```sh
npm test --prefix integrations/dsh-yunai-gateway
npm pack ./integrations/dsh-yunai-gateway
```

将生成包交给 DSH 的插件安装入口，更新已有 `dsh-yunai-gateway`。部署配置保留现有 Token、端口、允许来源与工作目录，在 `yunai-gateway` 插件行中添加：

```yaml
browserReadEnabled: true
```

重启网关后，`GET /yunai/health` 的 `browserReadEnabled` 应为 `true`。扩展仍使用原来的网关地址。网关 0.2.0 需要先升级才能提供该工具。

## 协议与授权

| 环节 | 行为 |
|---|---|
| 工具参数 | 空对象；拒绝 URL、标签页 ID、脚本等参数 |
| 对话连接 | 扩展在 `/prompt` 中附带本次随机 `browserClientId` |
| 读取请求 | SSE `browser_read`：`sessionId`、`callId`、固定 `toolName` |
| 本地确认 | 后台绑定发起对话的扩展文档 ID；仅该文档可以预览和确认 |
| 结果回传 | `POST /browser/result` 校验 Token、来源、会话、调用 ID 与连接 ID |
| 模型结果 | 正文、来源、标题、截断标识，类型为 `untrusted-browser-page-data` |

每份预览绑定页面文档 ID 与完整地址，页面刷新或跳转后需重新选择并预览。确认只发送已展示的正文，不重新采集。请求等待两分钟后过期；停止任务、断连和网关卸载会清理等待状态。每个会话同一时间只接受一个读取请求，重复或跨会话的应答会被拒绝。新建会话不再全局归档其他会话；切换时由扩展向 `/archive` 指定上一会话。

## 验证

自动化覆盖默认关闭、选择与预览、单次确认、来源字段处理、文档变化、会话归属、超时取消、正文上限，以及本地 HTTP 的请求、工具等待、结果回传和回复完成流程。`npm run check` 同时运行扩展与配套网关测试。

1.6.3 已在 Chrome 中加载构建扩展，通过侧栏页面完成请求、选择、预览、确认和继续回复；确认了真实 `sender.documentId` 可用于请求归属校验。实装验证使用本仓库网关代码和测试 DSH 执行器。真实 DSH 模型和企业页面联调需在部署后执行。
