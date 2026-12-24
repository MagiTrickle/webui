<script lang="ts">
  import { onMount } from "svelte";

  import { t } from "../../../shared/data/locale.svelte";
  import PolicyForm from "../../../shared/modules/keenetic/PolicyForm.svelte";
  import PageControls from "../../components/layout/PageControls.svelte";
  import { loadPolicyPage, policy, policyDirty, savePolicySettings } from "./state.svelte";

  import { overlay, toast } from "../../../shared/utils/events";

  const dirty = $derived(policyDirty());
  const valid = $derived(!policy.draft.enabled || Boolean(policy.draft.policy_id));
  const canSave = $derived(dirty && policy.loaded && !policy.saving && valid);
  const options = $derived(
    policy.policies.map((p) => ({
      value: p.id,
      label: p.name || p.id,
      description: [
        p.name && p.name !== p.id ? p.id : "",
        p.available ? "" : t("Policy unavailable"),
      ]
        .filter(Boolean)
        .join(" · "),
    })),
  );

  function handleEnabledChange(checked: boolean) {
    policy.draft.enabled = checked;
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

  <section
    class="policy-settings"
    aria-labelledby="keenetic-policy-title"
    aria-busy={policy.saving}
  >
    <PolicyForm
      title={t("Policy")}
      appName="MagiTrickle"
      {policy}
      {options}
      bind:enabled={() => policy.draft.enabled, handleEnabledChange}
      bind:mode={policy.draft.mode}
      bind:selectedId={policy.draft.policy_id}
      missingLabel={policy.draft.policy_id ||
        (policy.listLoaded && policy.policies.length === 0
          ? t("No policies found")
          : t("Select policy"))}
      onRetry={loadPolicyPage}
    />
  </section>
</div>

<style>
  .policy-page :global(.policy-controls) {
    border-bottom: 1px solid var(--bg-light-extra);
    padding-bottom: calc(0.4rem + 0.45rem);
  }
</style>
