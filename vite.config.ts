import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [vue()],
  build: {
    target: "chrome135",
    modulePreload: { polyfill: false },
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        sidepanel: "sidepanel.html",
        tools: "tools.html",
        options: "options.html",
        offscreen: "offscreen.html",
        ocrSandbox: "ocr-sandbox.html",
        popup: "popup.html"
      }
    }
  }
});
