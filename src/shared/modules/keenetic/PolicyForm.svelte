<script module lang="ts">
  import { locales, t } from "../../data/locale.svelte";

  import ru from "./ru.json";

  Object.assign(locales.ru, ru);
</script>

<script lang="ts">
  import Button from "../../components/ui/Button.svelte";
  import FormField from "../../components/ui/FormField.svelte";
  import Placeholder from "../../components/ui/Placeholder.svelte";
  import Select from "../../components/ui/Select.svelte";
  import SwitchField from "../../components/ui/SwitchField.svelte";

  type Props = {
    title: string;
    showTitle?: boolean;
    policy: {
      loading: boolean;
      loaded: boolean;
      failed: boolean;
      listing: boolean;
      listFailed: boolean;
      saving: boolean;
      persistencePending: boolean;
      policies: { id: string; available: boolean }[];
    };
    enabled: boolean;
    mode: "include" | "exclude";
    selectedId: string;
    options: { value: string; label: string; description?: string }[];
    missingLabel: string;
    onRetry: () => Promise<void>;
  };

  let {
    title,
    showTitle = false,
    policy,
    enabled = $bindable(),
    mode = $bindable(),
    selectedId = $bindable(),
    options,
    missingLabel,
    onRetry,
  }: Props = $props();

  const unavailable = $derived(
    Boolean(selectedId && !policy.policies.find((p) => p.id === selectedId)?.available),
  );
  const error = $derived(
    !policy.listing && policy.listFailed
      ? t("Could not load policies. Reload the page to retry.")
      : undefined,
  );
  const hint = $derived(
    !policy.listing && unavailable
      ? t("The filter will become active when the policy is available.")
      : undefined,
  );
</script>

<h2 id="keenetic-policy-title" class:section-title={showTitle} class:sr-only={!showTitle}>
  {title}
</h2>

{#if !policy.loaded}
  <Placeholder variant={policy.failed ? "error" : "loading"} minHeight="auto">
    {policy.failed ? t("Failed to load policy settings") : t("Loading...")}
    {#snippet actions()}
      {#if policy.failed}<Button disabled={policy.loading} onclick={() => void onRetry()}
          >{t("Retry")}</Button
        >{/if}
    {/snippet}
  </Placeholder>
{:else}
  <fieldset class="policy-layout" class:enabled disabled={policy.saving}>
    <div class="policy-switches">
      <SwitchField
        id="keenetic-policy-enabled"
        bind:checked={enabled}
        label={t("Use policy based filter")}
      />
      {#if enabled}
        <SwitchField
          id="keenetic-policy-mode"
          bind:checked={
            () => mode === "exclude", (checked) => (mode = checked ? "exclude" : "include")
          }
          ariaLabel={t("Processing mode")}
        >
          {mode === "include"
            ? t("Include: MT processes only devices in the selected policy")
            : t("Exclude: MT processes all devices except those in the selected policy")}
        </SwitchField>
      {/if}
    </div>
    {#if enabled}
      <div class="policy-fields">
        <FormField id="keenetic-policy-select" label={t("Router policy")} {hint} {error}>
          <Select
            triggerId="keenetic-policy-select"
            describedBy={error
              ? "keenetic-policy-select-error"
              : hint
                ? "keenetic-policy-select-hint"
                : undefined}
            {options}
            compact
            bounded
            triggerClass="form-control"
            bind:selected={selectedId}
            ariaLabel={t("Router policy")}
            disabled={policy.listing || policy.saving}
            invalid={Boolean(error)}
            missing={unavailable}
            {missingLabel}
          />
        </FormField>
      </div>
    {/if}
  </fieldset>
  {#if policy.persistencePending}
    <p class="notice" role="alert">
      {t("Changes are applied but not saved to disk. Retry saving.")}
    </p>
  {/if}
{/if}

<style>
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    border: 0;
  }
  .section-title {
    margin: 0 0 var(--space-2);
    padding-inline: var(--panel-inset);
    color: var(--text);
    font: 600 var(--text-body) / var(--line-height-body) var(--font);
  }
  fieldset {
    min-width: 0;
    border: 0;
    padding: 0;
    margin: 0;
  }
  .policy-layout {
    padding-inline: var(--panel-inset);
  }
  .policy-layout.enabled {
    display: grid;
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
    gap: var(--space-6);
    align-items: start;
  }
  .policy-switches,
  .policy-fields {
    min-width: 0;
  }
  .policy-fields {
    padding-block: var(--space-2);
  }
  .policy-fields :global(.select-wrap),
  .policy-fields :global([data-select-trigger]) {
    width: 100%;
    max-width: 100%;
    min-width: 0;
  }
  .notice {
    margin: var(--space-2) 0;
    padding-inline: var(--panel-inset);
    color: var(--text);
    font: 400 var(--text-small) / var(--line-height-body) var(--font);
  }
  fieldset :global(button:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
  @media (max-width: 700px) {
    .policy-layout.enabled {
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-4);
    }
    .policy-fields {
      padding-block: 0;
    }
  }
</style>
