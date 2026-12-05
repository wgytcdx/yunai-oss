import { mkdir, readFile } from "node:fs/promises";
import { build, transform } from "esbuild";
await mkdir(new URL("../dist/assets", import.meta.url), { recursive: true });

const minifyInlineCssPlugin = {
  name: "minify-inline-css",
  setup(buildApi) {
    buildApi.onLoad({ filter: /\.css$/ }, async (args) => {
      const raw = await readFile(args.path, "utf8");
      const { code } = await transform(raw, { loader: "css", minify: true, target: "chrome135" });
      return { contents: code, loader: "text" };
    });
  }
};

await Promise.all(
  Object.entries({
    background: "src/background/index.ts",
    content: "src/content/index.ts",
    frameBridge: "src/content/frameBridge.ts",
    pageTools: "src/pageTools/index.ts"
  }).map(([name, entry]) =>
    build({
      entryPoints: [entry],
      bundle: true,
      format: "iife",
      target: "chrome135",
      minify: true,
      legalComments: "none",
      plugins: [minifyInlineCssPlugin],
      outfile: `dist/assets/${name}.js`,
      define: { "process.env.NODE_ENV": JSON.stringify("production") }
    })
  )
);
