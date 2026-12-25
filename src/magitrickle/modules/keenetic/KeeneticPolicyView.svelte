<script lang="ts">
  import { onMount } from "svelte";

  import { fetchInterfaces } from "../../../shared/data/interfaces.svelte";
  import { t } from "../../../shared/data/locale.svelte";
  import PolicyForm from "../../../shared/modules/keenetic/PolicyForm.svelte";
  import RciTokenForm from "../../../shared/modules/keenetic/RciTokenForm.svelte";
  import PageControls from "../../components/layout/PageControls.svelte";
  import {
    loadPolicyPage,
    policy,
    policyDirty,
    rciToken,
    rciTokenDirty,
    rciTokenValid,
    savePolicySettings,
    saveRciTokenChanges,
  } from "./state.svelte";

  import { overlay, toast } from "../../../shared/utils/events";

  const hasPolicyChanges = $derived(policyDirty());
  const hasTokenChanges = $derived(rciTokenDirty());
  const policyValid = $derived(!policy.draft.enabled || Boolean(policy.draft.policy_id));
  const tokenError = $derived(
    rciToken.draft.trim() && !rciTokenValid()
      ? t("Token must contain only printable ASCII characters without spaces.")
      : undefined,
  );
  const busy = $derived(policy.saving || rciToken.saving);
  const canSave = $derived(
    !busy &&
      (hasPolicyChanges || hasTokenChanges) &&
      (!hasPolicyChanges || (policy.loaded && policyValid)) &&
      (!hasTokenChanges || rciTokenValid()),
  );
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
    const tokenChanged = hasTokenChanges;
    const policyChanged = hasPolicyChanges;
    overlay.show(t("saving changes..."));
    try {
      if (tokenChanged) {
        await saveRciTokenChanges();
      }
      if (policyChanged) {
        await savePolicySettings();
      }
      if (tokenChanged) {
        await Promise.allSettled([loadPolicyPage(), fetchInterfaces()]);
      }
      toast.success(t("Policy settings saved"));
    } catch {
      // fetcher already displays the error toast
    } finally {
      overlay.hide();
    }
  }

  function handleTokenInput() {
    if (rciToken.clearPending && rciToken.draft.length > 0) {
      rciToken.clearPending = false;
    }
  }

  function handleToggleClearToken() {
    rciToken.clearPending = !rciToken.clearPending;
    if (rciToken.clearPending) {
      rciToken.draft = "";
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
      title={t("Policies")}
      showTitle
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

  <RciTokenForm
    configured={rciToken.configured}
    bind:value={rciToken.draft}
    clearPending={rciToken.clearPending}
    disabled={busy}
    error={tokenError}
    onInput={handleTokenInput}
    onToggleClear={handleToggleClearToken}
  />
</div>
