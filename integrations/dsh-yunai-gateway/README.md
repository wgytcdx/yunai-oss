# dsh-yunai-gateway 0.3.4

DSH 的 HTTP/SSE 扩展网关，提供实时流式对话（订阅 `agent/assistant-stream` 逐分片推送并兼容持久 `assistant/message` 结算）、工具事件、提问与审批应答、取消和定向归档。启用 `browserReadEnabled` 后注册 `yunai_read_page`，由芋艿扩展逐次选择页面、预览并确认回传正文。

网关依赖 DSH 主机的 `sessionController`、`webServer` 服务；读取工具通过主机的 `tools.register` 注册。包内使用 Node.js 标准库。

在源码目录运行 `npm test` 检查协议、连接隔离和 HTTP 流程。使用 `npm pack` 打包，按现有 DSH profile 的插件更新方式替换同名包；保留已有网关配置。

配置字段：

| 字段 | 用途 |
|---|---|
| `token` | 网关 Bearer Token，空值会拒绝服务 |
| `allowedOrigins` | 允许的扩展来源 |
| `allowExtensionOrigins` | 是否允许扩展来源，默认 `true` |
| `cwd` | 新会话默认工作目录 |
| `timeoutMs` | 对话总时长上限（毫秒）。默认 3600000（1 小时）；正数按配置执行 |
| `standalonePort` | 可选固定端口；启用时监听本机回环地址 |
| `browserReadEnabled` | 默认 `false`，需同时启用扩展内的页面读取开关 |

新建会话不会归档其他会话。扩展切换对话时通过 `/yunai/archive` 指定上一会话。只读工具等待两分钟，每次连接、调用与结果应答分别绑定；结果为用户核对过的最多 16000 字符正文。

旧配置若保留了 `timeoutMs: 300000`，任务仍会在 5 分钟后结束接收。长任务请将运行中的配置改为 `timeoutMs: 3600000`。网关每 15 秒发送一次心跳；如经过反向代理，请允许 SSE 流式转发。

升级后重启网关，再检查 `/yunai/health` 的 `browserReadEnabled`。真实模型调用需在部署环境完成联调。
