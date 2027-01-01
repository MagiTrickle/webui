import "#magitrickle/demo";

import "./translations";

import { mount } from "svelte";

import "../shared/app.css";
import "./rules.css";
import "../shared/assets/fonts.css";

import App from "./App.svelte";

import { initOverlayScrollbar } from "../shared/utils/overlay-scrollbar";

const app = mount(App, { target: document.getElementById("app")! });

initOverlayScrollbar();

export default app;
