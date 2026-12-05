import { access, readFile } from "node:fs/promises";

const manifest = JSON.parse(await readFile(new URL("../dist/manifest.json", import.meta.url), "utf8"));
const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const requiredAssets = ["assets/background.js", "assets/content.js", "assets/frameBridge.js", "assets/pageTools.js"];
const requiredPages = ["sidepanel.html", "popup.html", "options.html", "tools.html", "offscreen.html", "ocr-sandbox.html"];
const referenced = new Set([
  manifest.background?.service_worker,
  ...manifest.content_scripts.flatMap((item) => item.js ?? [])
]);

for (const asset of requiredAssets) {
  if (!referenced.has(asset)) {
    throw new Error(`manifest 未引用必要构建产物：${asset}`);
  }
  await access(new URL(`../dist/${asset}`, import.meta.url));
}

if (manifest.version !== packageJson.version) {
  throw new Error(`manifest 版本未同步：manifest=${manifest.version}, package=${packageJson.version}`);
}

if (manifest.side_panel?.default_path !== "sidepanel.html" ||
    !["sidePanel", "contextMenus"].every((permission) => manifest.permissions.includes(permission))) {
  throw new Error("浏览器侧栏或右键菜单配置缺失。");
}
for (const page of requiredPages) {
  await access(new URL(`../dist/${page}`, import.meta.url));
}

console.log("manifest 校验通过");
