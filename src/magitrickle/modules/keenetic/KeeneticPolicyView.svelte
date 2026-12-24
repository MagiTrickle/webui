<script lang="ts">
  import { onMount } from "svelte";

  import Button from "../../../shared/components/ui/Button.svelte";
  import Placeholder from "../../../shared/components/ui/Placeholder.svelte";
  import Select from "../../../shared/components/ui/Select.svelte";
  import Switch from "../../../shared/components/ui/Switch.svelte";
  import { t } from "../../../shared/data/locale.svelte";
  import PageControls from "../../components/layout/PageControls.svelte";
  import { loadPolicyPage, policy, policyDirty, savePolicySettings } from "./state.svelte";

  import { overlay, toast } from "../../../shared/utils/events";

  const dirty = $derived(policyDirty());
  const selected = $derived(policy.policies.find((p) => p.id === policy.draft.policy_id));
  const unavailable = $derived(Boolean(policy.draft.policy_id && !selected?.available));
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
    if (unavailable) {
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

  async function handleSave() {
    if (!canSave) return;
    overlay.show(t("saving changes..."));
    try {
      await savePolicySettings();
      toast.success(t("Policy settings saved"));
    } catch {
      // fetcher already displays the error toast
    } finally {
      overlay.hide();
    }
  }

  function handleWindowKeydown(event: KeyboardEvent) {
    if (event.isComposing || event.altKey || event.shiftKey || !(event.ctrlKey || event.metaKey)) {
      return;
    }
    if (document.querySelector('[data-dialog-content][data-state="open"]')) return;
    if (event.code === "KeyS") {
      event.preventDefault();
      void handleSave();
    }
  }

  onMount(() => {
    void loadPolicyPage();
  });
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<div class="policy-page">
  <PageControls
    controlsClass="policy-controls"
    actionsClass="policy-controls-actions"
    {canSave}
    onSave={() => void handleSave()}
    saveButtonId="save-policy"
    saveLabel={t("Save Changes")}
  />

  {#if !policy.loaded}
    <Placeholder variant={policy.failed ? "error" : "loading"} minHeight="auto">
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
    <section class="policy-card" aria-labelledby="keenetic-policy-title" aria-busy={policy.saving}>
      <header class="policy-header">
        <h2 id="keenetic-policy-title">{t("Policy")}</h2>
        <p class="policy-desc">
          {t("Filter traffic processed by MagiTrickle by router policy.")}
        </p>
      </header>

      <div class="policy-body">
        <label class="switch-row" for="keenetic-policy-enabled">
          <Switch
            id="keenetic-policy-enabled"
            disabled={policy.saving}
            bind:checked={policy.draft.enabled}
            onCheckedChange={handleEnabledChange}
          />
          <span>{t("Use policy based filter")}</span>
        </label>

        {#if policy.draft.enabled}
          <label class="switch-row" for="keenetic-policy-mode">
            <Switch
              id="keenetic-policy-mode"
              disabled={policy.saving}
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
              missing={unavailable}
              bind:selected={policy.draft.policy_id}
              ariaLabel={t("Router policy")}
              disabled={policy.listing || policy.saving}
              invalid={Boolean(hint?.error)}
              missingLabel={policy.draft.policy_id ||
                (policy.listLoaded && policy.policies.length === 0
                  ? t("No policies found")
                  : t("Select policy"))}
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
      </div>

      {#if policy.persistencePending}
        <p class="notice" role="alert">
          {t("Changes are applied but not saved to disk. Retry saving.")}
        </p>
      {/if}
    </section>
  {/if}
</div>

<style>
  .policy-card {
    background-color: var(--bg-medium);
    border: 1px solid var(--bg-light-extra);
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
    align-items: flex-start;
    gap: var(--space-1);
    max-width: 100%;
    min-width: 0;
  }

  .field-label {
    font-size: var(--text-caption);
    color: var(--text-2);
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
</style>
