import { persistedState } from "../utils/persisted-state.svelte";

import ru from "../locales/ru.json" with { type: "json" };

export const locales: Record<string, Record<string, string>> = { en: {}, ru };

function systemLanguages(): readonly string[] {
  if (typeof navigator === "undefined") return [];
  if (navigator.languages?.length) return navigator.languages;
  return navigator.language ? [navigator.language] : [];
}

export function detectLocale(languages: readonly string[] = systemLanguages()): string {
  for (const tag of languages) {
    const base = tag.trim().toLowerCase().split(/[-_]/, 1)[0];
    if (Object.hasOwn(locales, base)) return base;
  }
  return "en";
}

export const locale = persistedState<string>("locale", detectLocale());
const translation = $derived(locales[locale.state.value] ?? locales.en);

if (typeof document !== "undefined") {
  $effect.root(() => {
    $effect(() => {
      document.documentElement.lang = locale.state.value;
    });
  });
}

export function t(key: string) {
  return translation[key] ?? key;
}
