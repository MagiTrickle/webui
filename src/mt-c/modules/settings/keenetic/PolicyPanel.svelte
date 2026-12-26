<script lang="ts">
  import { getContext, onMount } from "svelte";

  import { t } from "../../../../shared/data/locale.svelte";
  import PolicyForm from "../../../../shared/modules/keenetic/PolicyForm.svelte";
  import { settingsSection } from "../../../../shared/modules/settings/section-controls.svelte";
  import {
    acceptPolicyImport,
    fetchPolicySettings,
    policy,
    policyDirty,
    refreshPolicies,
    savePolicySettings,
    selectedPolicyId,
    stagePolicyImport,
  } from "./state.svelte";

  import {
    CONFIG_TRANSFER_CONTEXT,
    type ConfigTransferControls,
  } from "../../config-transfer/context";

  const section = settingsSection();
  const transfer = getContext<ConfigTransferControls | undefined>(CONFIG_TRANSFER_CONTEXT);
  const dirty = $derived(policyDirty());
  const selectedId = $derived(selectedPolicyId());
  const valid = $derived(
    !policy.draft.enabled || Boolean(selectedId && policy.listLoaded && !policy.listFailed),
  );
  const options = $derived([
    ...(policy.policies.some((p) => p.name === "mt" || p.id === "mt")
      ? []
      : [{ value: "mt", label: "mt" }]),
    ...policy.policies.map((p) => ({ value: p.id, label: p.name || p.id })),
  ]);

  onMount(() => {
    const unregister = transfer?.registerPolicy({
      get: () => (policy.loaded ? { ...policy.draft } : undefined),
      dirty: () => policy.loaded && policyDirty(),
      saving: () => policy.saving,
      valid: () => valid,
      stage: stagePolicyImport,
      accept: acceptPolicyImport,
      refresh: async () => {
        // The user can start a new draft while a whole-config request is in
        // flight. Keep it, and replace only a clean baseline with fresh data.
        await fetchPolicySettings(false, { fresh: true });
        if (policy.failed) throw new Error("Policy settings refresh failed");
      },
    });
    void fetchPolicySettings();
    if (!policy.listLoaded && !policy.listFailed) void refreshPolicies();
    const timer = setInterval(() => {
      if (
        policy.loaded &&
        !policy.saving &&
        (policy.runtime.state !== "disabled" || policy.draft.enabled)
      )
        void fetchPolicySettings(true);
    }, 3000);
    return () => {
      clearInterval(timer);
      unregister?.();
    };
  });
  async function save() {
    await savePolicySettings();
  }
</script>

<section
  id="keenetic"
  class="policy-settings"
  aria-labelledby="keenetic-policy-title"
  aria-busy={policy.saving}
  use:section={() => ({
    dirty,
    validationMessage:
      !valid && !policy.listing
        ? policy.listFailed
          ? t("Could not load policies. Reload the page to retry.")
          : undefined
        : undefined,
    canSave: dirty && policy.loaded && !policy.saving && valid,
    onSave: save,
  })}
>
  <PolicyForm
    title={t("Keenetic")}
    {policy}
    {options}
    bind:enabled={policy.draft.enabled}
    bind:mode={policy.draft.mode}
    bind:selectedId={() => selectedId, (id) => (policy.draft.policy_id = id)}
    missingLabel={policy.draft.policy_id
      ? `${policy.draft.policy_id} · ${t("Policy unavailable")}`
      : "mt"}
    onRetry={fetchPolicySettings}
  />
</section>
