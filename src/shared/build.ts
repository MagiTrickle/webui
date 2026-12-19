// Filled while packaging the daemon. The WebUI release never depends on its consumer.
const packageInfo = document.querySelector<HTMLMetaElement>('meta[name="package-version"]');
const value = packageInfo?.content;
export const version = value && !value.startsWith("__") ? value : "0.0.0";
export const isDev = packageInfo?.dataset.dev === "true" || version === "0.0.0";
export const webuiVersion = import.meta.env.VITE_WEBUI_VERSION;
export const repository = import.meta.env.VITE_APP_REPOSITORY;
