import "./translations";

import { mount } from "svelte";

import "../shared/app.css";
import "./rules.css";
import "../shared/assets/fonts.css";

import App from "./App.svelte";

import { initOverlayScrollbar } from "../shared/utils/overlay-scrollbar";

const app = mount(App, { target: document.getElementById("app")! });

initOverlayScrollbar({
  headerSelector: "[data-tabs-content][data-state='active'] .page-controls",
  targetSelector:
    "[data-tabs-content][data-state='active'] .group-list, [data-tabs-content][data-state='active'] .subscription-list",
});

export default app;
