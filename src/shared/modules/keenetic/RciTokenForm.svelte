<script lang="ts">
  import Button from "../../components/ui/Button.svelte";
  import { t } from "../../data/locale.svelte";

  type Props = {
    configured: boolean;
    value: string;
    clearPending: boolean;
    disabled?: boolean;
    error?: string;
    onInput?: () => void;
    onToggleClear: () => void;
  };

  let {
    configured,
    value = $bindable(),
    clearPending,
    disabled = false,
    error,
    onInput,
    onToggleClear,
  }: Props = $props();

  const hint = $derived(
    clearPending
      ? t("RCI token will be removed after saving.")
      : configured
        ? t("RCI token is configured.")
        : undefined,
  );
</script>

<section class="rci-token-section" aria-labelledby="keenetic-rci-token-title">
  <h2 id="keenetic-rci-token-title" class="section-title">
    <label for="keenetic-rci-token">{t("RCI access token")}</label>
  </h2>

  <div class="token-body">
    <div class="token-row">
      <input
        id="keenetic-rci-token"
        name="rci-token"
        type="text"
        class="token-input"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="none"
        spellcheck="false"
        enterkeyhint="done"
        {disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={error
          ? "keenetic-rci-token-error"
          : hint
            ? "keenetic-rci-token-hint"
            : undefined}
        placeholder={configured ? t("Enter new token to replace") : t("Paste Keenetic RCI token")}
        bind:value
        oninput={onInput}
      />

      {#if configured}
        <Button type="button" {disabled} onclick={onToggleClear}>
          {clearPending ? t("Cancel") : t("Remove")}
        </Button>
      {/if}
    </div>

    {#if error}
      <p id="keenetic-rci-token-error" class="field-error" role="alert">{error}</p>
    {:else if hint}
      <p id="keenetic-rci-token-hint" class="field-hint">{hint}</p>
    {/if}
  </div>
</section>

<style>
  .rci-token-section {
    margin-top: var(--space-6);
    padding-top: var(--space-5);
    border-top: 1px solid var(--bg-light-extra);
  }
  .section-title {
    margin: 0 0 var(--space-3);
    padding-inline: var(--panel-inset);
    color: var(--text);
    font: 600 var(--text-body) / var(--line-height-body) var(--font);
  }
  .section-title label {
    color: inherit;
    font: inherit;
    cursor: pointer;
  }
  .token-body {
    display: grid;
    gap: var(--space-2);
    padding-inline: var(--panel-inset);
  }
  .token-row {
    display: flex;
    gap: var(--space-2);
    align-items: center;
  }
  .token-input {
    box-sizing: border-box;
    width: 100%;
    max-width: 33rem;
    min-width: 0;
    min-height: var(--control-height);
    padding: var(--space-2);
    border: 1px solid var(--bg-light-extra);
    border-radius: var(--radius-panel);
    background: var(--bg-light);
    color: var(--text);
    font: 400 max(1rem, var(--text-body)) / var(--line-height-body) var(--font);
  }
  .token-input[aria-invalid="true"] {
    border-color: var(--red);
  }
  .token-input:focus-visible {
    outline: 1px solid var(--accent);
    outline-offset: 1px;
  }
  .token-input:disabled {
    opacity: 0.55;
  }
  .field-error,
  .field-hint {
    margin: 0;
    font: 400 var(--text-caption) / var(--line-height-body) var(--font);
    overflow-wrap: anywhere;
  }
  .field-error {
    color: var(--red);
  }
  .field-hint {
    color: var(--text-2);
  }
  @media (max-width: 700px) {
    .token-row {
      flex-direction: column;
      align-items: stretch;
    }
    .token-input {
      max-width: none;
    }
  }
</style>
