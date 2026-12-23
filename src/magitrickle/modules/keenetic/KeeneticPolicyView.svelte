<script lang="ts">
  import { onMount } from "svelte";

  import Button from "../../../shared/components/ui/Button.svelte";
  import Placeholder from "../../../shared/components/ui/Placeholder.svelte";
  import Select from "../../../shared/components/ui/Select.svelte";
  import Switch from "../../../shared/components/ui/Switch.svelte";
  import { t } from "../../../shared/data/locale.svelte";
  import { loadPolicyPage, policy, policyDirty, savePolicySettings } from "./state.svelte";

  import { Save } from "../../../shared/components/ui/icons";
  import { toast } from "../../../shared/utils/events";

  const dirty = $derived(policyDirty());
  const selected = $derived(policy.policies.find((p) => p.id === policy.draft.policy_id));
  const valid = $derived(!policy.draft.enabled || Boolean(policy.draft.policy_id));
  const canSave = $derived(dirty && policy.loaded && !policy.saving && valid);
  const options = $derived(
    policy.policies.map((p) => ({
      value: p.id,
      label: p.name && p.name !== p.id ? `${p.name} (${p.id})` : p.id,
      description: p.available ? undefined : t("Policy unavailable"),
    })),
  );
  const hint = $derived.by(() => {
    if (policy.listing) return null;
    if (policy.listFailed) {
      return { text: t("Could not load policies from router RCI."), error: true };
    }
    if (policy.draft.policy_id && !selected?.available) {
      return {
        text: t("The filter will become active when the policy is available."),
        error: false,
      };
    }
    return null;
  });

  function handleEnabledChange(checked: boolean) {
    if (checked && !policy.draft.policy_id && policy.policies.length > 0) {
      policy.draft.policy_id = policy.policies[0].id;
    }
  }

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (!canSave) return;
    try {
      await savePolicySettings();
      toast.success(t("Policy settings saved"));
    } catch {
      // fetcher already displays the error toast
    }
  }

  onMount(() => {
    void loadPolicyPage();
  });
</script>

<form
  class="policy-card"
  aria-labelledby="keenetic-policy-title"
  aria-busy={policy.saving}
  onsubmit={handleSubmit}
>
  <header class="policy-header">
    <h2 id="keenetic-policy-title">{t("Policy")}</h2>
    <p class="policy-desc">
      {t("Filter traffic processed by MagiTrickle by router policy.")}
    </p>
  </header>

  {#if !policy.loaded}
    <Placeholder variant={policy.failed ? "error" : "loading"} minHeight="180px">
      {policy.failed ? t("Failed to load policy settings") : t("Loading...")}
      {#snippet actions()}
        {#if policy.failed}
          <Button type="button" disabled={policy.loading} onclick={() => void loadPolicyPage()}>
            {t("Retry")}
          </Button>
        {/if}
      {/snippet}
    </Placeholder>
  {:else}
    <fieldset class="policy-body" disabled={policy.saving}>
      <legend class="visually-hidden">{t("Policy")}</legend>

      <label class="switch-row" for="keenetic-policy-enabled">
        <Switch
          id="keenetic-policy-enabled"
          bind:checked={policy.draft.enabled}
          onCheckedChange={handleEnabledChange}
        />
        <span>{t("Use policy based filter")}</span>
      </label>

      {#if policy.draft.enabled}
        <label class="switch-row" for="keenetic-policy-mode">
          <Switch
            id="keenetic-policy-mode"
            bind:checked={
              () => policy.draft.mode === "exclude",
              (checked) => (policy.draft.mode = checked ? "exclude" : "include")
            }
          />
          <span>
            {policy.draft.mode === "include"
              ? t("Include: process only traffic from the selected policy")
              : t("Exclude: skip traffic from the selected policy and process all other traffic")}
          </span>
        </label>

        <div class="policy-field">
          <label class="field-label" for="keenetic-policy-select">{t("Router policy")}</label>
          <Select
            triggerId="keenetic-policy-select"
            describedBy={hint ? "keenetic-policy-hint" : undefined}
            {options}
            compact
            bounded
            bind:selected={policy.draft.policy_id}
            ariaLabel={t("Router policy")}
            disabled={policy.listing || policy.saving}
            invalid={Boolean(hint?.error)}
            missingLabel={policy.draft.policy_id
              ? `${policy.draft.policy_id} · ${t("Policy unavailable")}`
              : policy.listLoaded && policy.policies.length === 0
                ? t("No policies found")
                : t("Select policy")}
          />
          {#if hint}
            <p
              id="keenetic-policy-hint"
              class="field-hint"
              class:error={hint.error}
              role={hint.error ? "alert" : undefined}
            >
              {hint.text}
            </p>
          {/if}
        </div>
      {/if}
    </fieldset>

    {#if policy.persistencePending}
      <p class="notice" role="alert">
        {t("Changes are applied but not saved to disk. Retry saving.")}
      </p>
    {/if}

    <footer class="policy-actions">
      <Button type="submit" class="accent" inactive={!canSave}>
        <Save size={18} aria-hidden="true" />
        <span>{t("Save Changes")}</span>
      </Button>
    </footer>
  {/if}
</form>

<style>
  .visually-hidden {
    position: absolute;
    clip-path: inset(50%);
    overflow: hidden;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    border: 0;
    white-space: nowrap;
  }

  .policy-card {
    background-color: var(--bg-medium);
    border: 1px solid var(--border-light);
    border-radius: var(--radius-panel);
    padding: var(--space-5);
    display: flex;
    flex-direction: column;
    gap: var(--space-4);
  }

  h2 {
    margin: 0;
    font-size: 1.15rem;
    font-weight: 500;
    color: var(--text);
  }

  .policy-desc {
    margin-block: var(--space-1) 0;
    font-size: var(--text-small);
    color: var(--text-2);
    line-height: var(--line-height-body);
  }

  fieldset {
    border: 0;
    padding: 0;
    margin: 0;
    min-width: 0;
  }

  .policy-body {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-4);
  }

  .switch-row {
    display: inline-flex;
    align-items: center;
    gap: var(--space-3);
    cursor: pointer;
    font-size: var(--text-small);
    line-height: var(--line-height-body);
    color: var(--text);
  }

  .policy-field {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    width: 100%;
    max-width: 24rem;
    min-width: 0;
  }

  .field-label {
    font-size: var(--text-caption);
    color: var(--text-2);
  }

  .policy-field :global(.select-wrap),
  .policy-field :global([data-select-trigger]) {
    width: 100%;
    max-width: 100%;
  }

  .field-hint {
    margin: var(--space-1) 0 0;
    font-size: var(--text-caption);
    color: var(--text-2);
  }

  .field-hint.error {
    color: var(--red);
  }

  .notice {
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-radius: var(--radius-panel);
    border: 1px solid var(--yellow);
    background-color: color-mix(in srgb, var(--yellow) 12%, transparent);
    font-size: var(--text-small);
    color: var(--text);
  }

  .policy-actions {
    display: flex;
    justify-content: flex-end;
    padding-block-start: var(--space-2);
    border-top: 1px solid var(--border-light);
  }

  .policy-actions :global(button) {
    gap: 0.45rem;
  }
</style>
