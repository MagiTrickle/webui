<script lang="ts">
  import { Popover } from "bits-ui";
  import { onMount } from "svelte";

  import Button from "../../components/ui/Button.svelte";
  import Switch from "../../components/ui/Switch.svelte";
  import { t } from "../../data/locale.svelte";
  import type { UpdatesStore } from "./store.svelte";

  import { headerVersion, isDev } from "../../build";
  import { candidate, isActive, releaseWeb } from "./releases";

  let { store }: { store: UpdatesStore } = $props();
  const updates = $derived(store.updates);
  const webUrl = $derived(releaseWeb(store.config.repo));

  onMount(() => store.mountUpdates());

  const displayVersion = headerVersion();
  const isMobile =
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const reloadInstruction = isMobile
    ? "Refresh the page in your browser."
    : /Mac/i.test(navigator.platform)
      ? "Press ⌘R to reload the page."
      : "Press F5 to reload the page.";
  const choice = $derived(candidate(updates.release, updates.info, updates.status, store.config));
  const busy = $derived(isActive(updates.status) || updates.submitting || updates.reconnecting);
  const failed = $derived(["failed", "interrupted"].includes(updates.status.stage));
  const completed = $derived(
    updates.installedThisSession && !busy && !failed && !updates.error && !choice.newer,
  );
  const upToDate = $derived(
    completed ||
      (!!updates.info &&
        updates.checkedAt > 0 &&
        !!updates.release &&
        !updates.checking &&
        !updates.error &&
        !failed &&
        !choice.reason &&
        !choice.newer &&
        !busy),
  );
  const canUpdate = $derived(
    !busy && !completed && !updates.checking && !updates.error && !!choice.asset && !choice.reason,
  );
  const canRetry = $derived(!busy && !updates.checking && !!updates.error);
  const statusText = $derived(
    {
      idle: "Ready to update",
      queued: "Preparing update",
      checking: "Verifying GitHub release",
      downloading: "Downloading package",
      verifying: "Verifying package checksum",
      backing_up: "Backing up settings",
      installing: "Installing package",
      restarting: "Waiting for service restart",
      succeeded: "Update installed",
      failed: "Update failed",
      interrupted: "Update interrupted",
    }[updates.status.stage],
  );
</script>

<div class="version">
  <Popover.Root
    bind:open={updates.dialogOpen}
    onOpenChange={(open) => {
      if (open) void store.checkUpdates();
    }}
  >
    <Popover.Trigger
      class="version-trigger"
      aria-label={`${t("Software update")}: ${displayVersion}${choice.newer ? `. ${t("New version available")}` : ""}`}
    >
      <span class="version-text">{displayVersion}</span>
      {#if store.config.devBadge && isDev}
        <span class="dev-badge">beta</span>
      {/if}
      {#if choice.newer || (!store.config.devBadge && isDev)}
        <span class="version-dot" class:available={choice.newer} aria-hidden="true"></span>
      {/if}
    </Popover.Trigger>
    <Popover.Portal>
      <Popover.Content
        class="update-popover"
        role="dialog"
        side="bottom"
        align="end"
        sideOffset={8}
        collisionPadding={8}
        aria-label={t("Software update")}
      >
        <div class="update-action" class:ready={canUpdate || canRetry} class:busy aria-busy={busy}>
          <Button
            type="button"
            class="accent"
            inactive={!canUpdate && !canRetry && !busy}
            disabled={!canUpdate && !canRetry}
            onclick={() => void (canRetry ? store.checkUpdates(true) : store.installUpdate())}
            >{busy
              ? t("Updating…")
              : updates.checking
                ? t("Checking for updates")
                : canRetry
                  ? t("Check for updates")
                  : upToDate
                    ? t("Up to date")
                    : t("Update")}</Button
          >
        </div>
        <div role="status" aria-live="polite">
          {#if completed && !store.config.autoReload}
            <p>{t(reloadInstruction)}</p>
          {:else if busy}
            <span class="sr-only"
              >{updates.reconnecting
                ? t("Reconnecting to router; update status is not yet known")
                : t(statusText)}</span
            >
          {:else if failed && !updates.status.error}
            <p>{t(statusText)}</p>
          {/if}
          {#if updates.release && updates.error}<p>{t(updates.error)}</p>{/if}
          {#if !busy && !completed && choice.reason}<p>{t(choice.reason)}</p>{/if}
        </div>
        {#if updates.status.error || (failed && (updates.status.output || updates.status.exit_code !== undefined))}
          <div role="alert">
            {#if updates.status.error}<p>{t(updates.status.error)}</p>{/if}
            {#if failed && updates.status.exit_code !== undefined}
              <p>{t("Exit code")}: {updates.status.exit_code}</p>
            {/if}
            {#if failed && updates.status.output}
              <pre class="update-output">{updates.status.output}</pre>
            {/if}
          </div>
        {/if}
        <div class="update-footer">
          {#if updates.release}
            <a
              class="release-notes"
              href={`${webUrl}/tag/${encodeURIComponent(updates.release.tag_name)}`}
              target="_blank"
              rel="noopener noreferrer">{updates.release.tag_name} · {t("Release notes")}</a
            >
          {:else if updates.error}
            <p class="footer-error" role="status" aria-live="polite">{t(updates.error)}</p>
          {/if}
          <label class="dev-builds">
            <Switch
              checked={updates.preview}
              onCheckedChange={store.setUpdateChannel}
              disabled={busy || updates.checking}
              aria-label={t("beta")}
            />
            <span>{t("beta")}</span>
          </label>
        </div>
      </Popover.Content>
    </Popover.Portal>
  </Popover.Root>
</div>

<style>
  .version {
    min-width: 0;
  }
  :global(.version-trigger) {
    max-width: 100%;
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    min-width: 0;
    padding: 0.35rem 0;
    border: 0;
    background: transparent;
    color: var(--text-2);
    font: inherit;
    cursor: pointer;
  }
  :global(.version-trigger:focus-visible) {
    outline: 2px solid var(--blue-light-extra);
    outline-offset: 3px;
    border-radius: 0.25rem;
  }
  .version-text {
    font-size: smaller;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .dev-badge {
    background: repeating-linear-gradient(45deg, #ffcc00, #ffcc00 10px, #ff6600 10px, #ff6600 20px);
    color: black;
    font-weight: bold;
    padding: 4px 4px;
    border-radius: 4px;
    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
    flex: 0 0 auto;
    white-space: nowrap;
  }
  .version-dot {
    order: -1;
    width: 6px;
    height: 6px;
    flex: 0 0 auto;
    border-radius: 50%;
    background: var(--orange);
  }
  .version-dot.available {
    background: var(--blue-light-extra);
  }
  :global(.update-popover) {
    z-index: 50;
    width: 17rem;
    max-width: calc(100vw - 16px);
    box-sizing: border-box;
    max-height: var(--bits-popover-content-available-height);
    overflow: auto;
    padding: 0.65rem;
    background: var(--bg-light);
    border: 1px solid var(--border-light);
    border-radius: 0.5rem;
    box-shadow: 0 4px 16px #0003;
    color: var(--text);
    font: 0.9rem var(--font);
    overflow-wrap: anywhere;
  }
  .update-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
    margin-top: 0.6rem;
    flex-wrap: wrap;
  }
  .footer-error {
    flex: 1;
    min-width: 0;
    margin: 0;
    font-size: 0.8rem;
    color: var(--text-2);
  }
  .dev-builds {
    margin-left: auto;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 0.8rem;
    color: var(--text-2);
    white-space: nowrap;
    cursor: pointer;
  }
  .update-footer :global([data-switch-root]:focus-visible) {
    outline: 2px solid var(--orange);
    outline-offset: 3px;
  }
  .dev-builds :global([data-switch-root][data-state="checked"]) {
    background-color: var(--orange);
  }
  .release-notes {
    display: inline-flex;
    align-items: center;
    min-height: 24px;
    min-width: 0;
    text-align: left;
    font-size: 0.8rem;
    color: var(--blue-light-extra);
  }
  .update-action :global(button) {
    width: 100%;
  }
  .update-action :global(button.accent) {
    overflow: hidden;
    transition:
      color 0.3s ease,
      opacity 0.3s ease;
  }
  .update-action.ready :global(button.accent) {
    color: var(--accent);
  }
  .update-action.ready :global(button.accent::before) {
    inset: 0;
    width: auto;
    height: auto;
    aspect-ratio: auto;
    transform: none;
    animation: none;
    opacity: 1;
    background: color-mix(in srgb, var(--accent), transparent 35%);
  }
  .update-action :global(button.accent::after) {
    transition: background-color 0.3s ease;
  }
  .update-action.ready :global(button.accent::after) {
    background: color-mix(in srgb, var(--accent) 8%, var(--bg-light));
  }
  .update-action.ready :global(button.accent:hover::after) {
    background: color-mix(in srgb, var(--accent) 14%, var(--bg-light));
  }
  .update-action :global(button.accent::before) {
    opacity: 0;
    animation-play-state: paused;
  }
  .update-action.busy :global(button.accent::before) {
    opacity: 1;
    animation-play-state: running;
  }
  .update-action.busy :global(button) {
    cursor: wait;
  }
  p {
    margin: 0.6rem 0 0;
    color: var(--text-2);
  }
  .update-output {
    max-width: 32rem;
    max-height: 12rem;
    margin: 0.6rem 0 0;
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    color: var(--text-2);
    font-size: var(--text-small);
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
