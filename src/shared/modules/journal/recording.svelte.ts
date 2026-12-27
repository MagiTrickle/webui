import { onDestroy } from "svelte";

import { t } from "../../data/locale.svelte";
import type { SectionControls } from "../settings/section-controls.svelte";

import { fetcher } from "../../utils/fetcher";

export type RecordingAction = "start" | "stop" | "clear";

export class RecordingControls {
  confirmation = $state<RecordingAction | null>(null);
  busy = $state(false);
  #failure = $state<RecordingAction | null>(null);
  #destroyed = false;
  #apply: (action: RecordingAction, result: unknown) => void;

  constructor(apply: (action: RecordingAction, result: unknown) => void) {
    this.#apply = apply;
    onDestroy(() => (this.#destroyed = true));
  }

  get error() {
    if (!this.#failure) return "";
    return this.#failure === "clear"
      ? t("Failed to clear DNS queries")
      : t("Failed to change DNS recording");
  }

  section(enabled: boolean, disabled: boolean): SectionControls {
    return {
      dirty: false,
      canSave: false,
      hideSave: true,
      onSave: async () => {},
      contextAction: {
        label: enabled ? t("Stop recording") : t("Start recording"),
        icon: enabled ? "stop" : "record",
        pressed: enabled,
        disabled: disabled || this.busy,
        onclick: () => (this.confirmation = enabled ? "stop" : "start"),
      },
    };
  }

  async confirm() {
    const action = this.confirmation;
    if (!action || this.busy) return;
    this.confirmation = null;
    this.busy = true;
    this.#failure = null;
    const options = { silent: true, timeoutMs: 8000 };
    try {
      const result =
        action === "clear"
          ? await fetcher<unknown>("/system/dns/queries", { ...options, method: "DELETE" })
          : await fetcher.put<unknown>(
              "/system/dns/capture",
              { enabled: action === "start" },
              options,
            );
      if (
        action === "clear" &&
        (!result || typeof result !== "object" || !("cleared" in result) || result.cleared !== true)
      ) {
        throw new Error("Invalid DNS clear response");
      }
      if (!this.#destroyed) this.#apply(action, result);
    } catch {
      if (!this.#destroyed) this.#failure = action;
    } finally {
      this.busy = false;
    }
  }
}
