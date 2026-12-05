import { createApp } from "vue";
import App from "./App.vue";
import { installDocumentTheme } from "../shared/theme";
import "../shared/ui.css";
import "./styles.css";
import "../shared/process.css";
import "../shared/markdown.css";

installDocumentTheme();
createApp(App).mount("#app");
