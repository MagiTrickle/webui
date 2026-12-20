// Filled while packaging the daemon.
const packageInfo = document.querySelector<HTMLMetaElement>('meta[name="package-version"]');
const value = packageInfo?.content;
export const version = value && !value.startsWith("__") ? value : "0.0.0";
export const isDev = packageInfo?.dataset.dev === "true" || version === "0.0.0";
export const repository = import.meta.env.VITE_APP_REPOSITORY;

export function headerVersion() {
  return version.replace(/\s*\([a-f0-9]{7,40}\)$|~git\d{14}\.[a-f0-9]{7,40}$/i, "");
}
