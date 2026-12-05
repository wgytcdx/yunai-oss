# 项目内置 Skill 模板

复制本目录并重命名，例如 `skills/my-browser-skill/`，然后：

1. 将 `skill.json.example` 重命名为 `skill.json` 并填写元数据。
2. 将 `browser.js.example` 重命名为 `browser.js` 并实现一次性页面操作。
3. 执行 `npm run build`。构建会自动发现、校验并复制 Skill。

如果只需要一个 JS 文件，可以直接复制 `browser-skill.js.example` 到 `skills/my-browser-skill.js`，在文件头填写 `@yunai-skill` 元数据并完成脚本；不需要创建目录或修改注册表。

## 约束

- `id` 只能使用小写字母、数字和短横线，并且全项目唯一。
- `entry` 必须位于当前 Skill 目录内。
- 浏览器脚本应返回 `{ ok: boolean, message: string }`。
- 使用 `MAIN` 仅限必须访问页面自身全局变量的场景，默认使用 `ISOLATED`。
- `allowedMatches` 应尽量收窄到真实业务域名。
- 涉及登录态、提交、修改数据等操作必须设置 `requiresConfirmation: true`。
- 当前项目运行时只启用 `browser`；Shell 脚本需要后续接入本机或内网 Agent，不能由 Chrome 直接执行。
