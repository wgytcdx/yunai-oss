import { createApp } from "vue";
import App from "./Popup.vue";
import { installDocumentTheme } from "../shared/theme";
import "./styles.css";

installDocumentTheme();

if (globalThis.chrome?.extension?.getViews({ type: "popup" }).includes(window)) {
  document.documentElement.classList.add("toolbar-popup");
}

createApp(App).mount("#app");
