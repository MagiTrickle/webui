import { test } from "bun:test";
import assert from "node:assert/strict";

import { installSvelteRunesMocks } from "../../mocks/setup-svelte-runes";

installSvelteRunesMocks();
const { detectLocale } = await import("../../../src/shared/data/locale.svelte");

test("detectLocale selects ru for Russian tags and falls back to en otherwise", () => {
  for (const languages of [["ru"], ["ru-RU"], ["RU-ru"], ["ru_RU"], ["ru-RU", "en-US"]]) {
    assert.equal(detectLocale(languages), "ru");
  }
  for (const languages of [
    ["en-US", "ru-RU"],
    ["de-DE", "fr-FR"],
    ["uk-UA", "en-US", "ru-RU"],
    ["__proto__", "constructor", ""],
    [],
  ]) {
    assert.equal(detectLocale(languages), "en");
  }
  assert.equal(detectLocale(["uk-UA", "ru-RU"]), "ru");
});

test("detectLocale falls back from navigator.languages to navigator.language", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const setNavigator = (value: unknown) =>
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      writable: true,
      value,
    });
  try {
    setNavigator({ languages: [], language: "ru-RU" });
    assert.equal(detectLocale(), "ru");

    setNavigator({ languages: ["en-GB", "ru-RU"], language: "ru-RU" });
    assert.equal(detectLocale(), "en");

    setNavigator({ languages: [], language: "fr-FR" });
    assert.equal(detectLocale(), "en");

    setNavigator(undefined);
    assert.equal(detectLocale(), "en");
  } finally {
    if (original) Object.defineProperty(globalThis, "navigator", original);
    else delete (globalThis as { navigator?: unknown }).navigator;
  }
});
