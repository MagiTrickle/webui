<script lang="ts">
  import { onMount } from "svelte";

  import Button from "../../../shared/components/ui/Button.svelte";
  import Placeholder from "../../../shared/components/ui/Placeholder.svelte";
  import { t } from "../../../shared/data/locale.svelte";
  import DnsInterceptionFields from "../../../shared/modules/dns/DnsInterceptionFields.svelte";
  import PageControls from "../../components/layout/PageControls.svelte";
  import { dnsProxy } from "./state.svelte";

  import { toast } from "../../../shared/utils/events";

  const inactiveHint = $derived(
    dnsProxy.snapshot?.context.disableRemap53
      ? "External DNS interception is inactive while interception on port 53 is disabled."
      : dnsProxy.snapshot?.context.mode === "nfqueue"
        ? "These settings are kept for DNS proxy mode and do not change NFQUEUE observation."
        : dnsProxy.snapshot?.context.mode === "auto"
          ? "Automatic mode uses the DNS proxy while external DNS interception is enabled."
          : undefined,
  );
  const upstreamEndpoint = $derived.by(() => {
    const upstream = dnsProxy.snapshot?.context.upstream;
    if (!upstream) return "";
    const address = upstream.address.replace(/^\[|\]$/g, "");
    return `${address.includes(":") ? `[${address}]` : address}:${upstream.port}`;
  });
  const modes: Record<string, string> = {
    auto: "Automatic",
    proxy: "DNS proxy",
    nfqueue: "NFQUEUE",
    stopped: "Stopped",
  };

  async function save() {
    if (await dnsProxy.save()) toast.success(t("DNS interception settings saved"));
  }

  function handleWindowKeydown(event: KeyboardEvent) {
    if (
      event.code !== "KeyS" ||
      event.isComposing ||
      event.altKey ||
      event.shiftKey ||
      !(event.ctrlKey || event.metaKey) ||
      document.querySelector('[data-dialog-content][data-state="open"]')
    )
      return;
    event.preventDefault();
    void save();
  }

  onMount(() => void dnsProxy.load());
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<div class="dns-page">
  <PageControls
    canSave={dnsProxy.canSave}
    onSave={() => void save()}
    saveButtonId="save-dns-proxy"
    saveLabel={t("Save Changes")}
  />
  {#if !dnsProxy.snapshot}
    <Placeholder variant={dnsProxy.error ? "error" : "loading"} minHeight="auto">
      {dnsProxy.unavailable
        ? t("This backend does not support DNS interception settings in the web interface.")
        : dnsProxy.error
          ? t("Failed to load DNS interception settings.")
          : t("Loading...")}
      {#snippet actions()}
        {#if dnsProxy.error && !dnsProxy.unavailable}
          <Button disabled={dnsProxy.loading} onclick={() => void dnsProxy.load()}
            >{t("Retry")}</Button
          >
        {/if}
      {/snippet}
    </Placeholder>
  {:else}
    <section class="dns-card" aria-labelledby="dns-proxy-title" aria-busy={dnsProxy.saving}>
      <header>
        <h2 id="dns-proxy-title">{t("DNS interception")}</h2>
        <p class="hint">{t("Saving may briefly interrupt DNS processing.")}</p>
      </header>
      <dl class="context">
        <div>
          <dt>{t("Configured DNS mode")}</dt>
          <dd>{t(modes[dnsProxy.snapshot.context.mode])}</dd>
        </div>
        <div>
          <dt>{t("Active DNS mode")}</dt>
          <dd>{t(modes[dnsProxy.snapshot.runtime.mode])}</dd>
        </div>
        <div>
          <dt>{t("DNS interception interfaces")}</dt>
          <dd>{dnsProxy.snapshot.context.link.join(", ") || "—"}</dd>
        </div>
        <div>
          <dt>{t("Upstream DNS server")}</dt>
          <dd>{upstreamEndpoint}</dd>
        </div>
      </dl>
      <DnsInterceptionFields
        id="dns-intercept-all"
        bind:enabled={dnsProxy.interceptAll}
        bind:exclusions={dnsProxy.exclusions}
        disabled={dnsProxy.saving || dnsProxy.loading}
        {inactiveHint}
        error={!dnsProxy.built.success ? dnsProxy.built.issues[0].message : undefined}
      />
      {#if dnsProxy.persistencePending}
        <p class="notice" role="alert">
          {t("Changes are applied but not saved to disk. Retry saving.")}
        </p>
      {/if}
      {#if dnsProxy.error}
        <p class="error" role="alert">{t(dnsProxy.error)}</p>
        <div>
          <Button
            disabled={dnsProxy.saving || dnsProxy.loading}
            onclick={() => void dnsProxy.load(true)}>{t("Reload saved settings")}</Button
          >
        </div>
      {/if}
    </section>
  {/if}
</div>

<style>
  .dns-card {
    display: grid;
    gap: var(--space-4);
    min-width: 0;
    padding: var(--space-5);
    border: 1px solid var(--bg-light-extra);
    border-radius: var(--radius-panel);
    background: var(--bg-medium);
  }
  h2 {
    margin: 0;
    font-size: 1.15rem;
    font-weight: 500;
  }
  .hint {
    margin: var(--space-1) 0 0;
    color: var(--text-2);
    font-size: var(--text-small);
    line-height: var(--line-height-body);
  }
  .context {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-3);
    margin: 0;
    font-size: var(--text-small);
  }
  dt {
    color: var(--text-2);
  }
  dd {
    margin: var(--space-1) 0 0;
    overflow-wrap: anywhere;
  }
  .notice,
  .error {
    margin: 0;
    font-size: var(--text-small);
    line-height: var(--line-height-body);
  }
  .notice {
    color: var(--yellow);
  }
  .error {
    color: var(--red);
  }
  @media (max-width: 700px) {
    .context {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
