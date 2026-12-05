import { createApp } from "vue";
import App from "./App.vue";
import { installDocumentTheme } from "../shared/theme";
import "./styles.css";

installDocumentTheme();
createApp(App).mount("#app");
