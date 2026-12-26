<script lang="ts">
  import { onMount, untrack } from "svelte";

  import Button from "../../../../shared/components/ui/Button.svelte";
  import GenericDialog from "../../../../shared/components/ui/GenericDialog.svelte";
  import { requireAuthentication, token } from "../../../../shared/data/auth.svelte";
  import { locales, t } from "../../../../shared/data/locale.svelte";
  import { JournalBuffer } from "../../../../shared/modules/journal/buffer.svelte";
  import JournalPanel from "../../../../shared/modules/journal/JournalPanel.svelte";
  import MatchBadge from "../../../../shared/modules/journal/MatchBadge.svelte";
  import { settingsSection } from "../../../../shared/modules/settings/section-controls.svelte";
  import type { GroupsStore } from "../../groups/groups.svelte";
  import type { SubscriptionsStore } from "../../subscriptions/subscriptions.svelte";

  import { journalRuleAdder } from "../../../../shared/modules/journal/data";
  import { API_BASE, fetcher } from "../../../../shared/utils/fetcher";
  import { defaultRule } from "../../../utils/defaults";
  import { groupDnsBursts, type DnsQuery } from "./data";
  import { createDnsHistory, parseCaptureState, type CaptureState } from "./history";
  import translations from "./ru.json";
  import { subscribeDnsQueries, type StreamState } from "./stream";

  type Props = {
    active?: boolean;
    groupsStore?: GroupsStore;
    subscriptionsStore?: SubscriptionsStore;
    onOpenRule: (panelId: string, ruleId: string) => void;
  };
  let { active = true, groupsStore, subscriptionsStore, onOpenRule }: Props = $props();
  Object.assign(locales.ru, translations);
  const section = settingsSection();
  const buffer = new JournalBuffer<DnsQuery>();
  const queries = $derived(buffer.entries);
  let clientNames = $state.raw<ReadonlyMap<string, string>>(new Map());
  const matches = $derived.by(() => {
    const byId = new Map<string, { name: string; color?: string; subscription?: boolean }>();
    for (const group of groupsStore?.data ?? []) {
      byId.set(group.id, { name: group.name, color: group.color });
    }
    for (const sub of subscriptionsStore?.data ?? []) {
      byId.set(sub.id, { name: sub.name, subscription: true });
    }
    return byId;
  });
  // Empty placeholder until the server advertises its byte-derived bound.
  let capacity = $state(1);
  let capture = $state.raw<CaptureState | null>(null);
  let changing = $state(false);
  let confirmation = $state<"start" | "stop" | "clear" | null>(null);
  const confirmationLabel = $derived(
    confirmation === "clear"
      ? t("Clear history")
      : confirmation === "stop"
        ? t("Stop recording")
        : t("Start recording"),
  );
  const confirmationMessage = $derived(
    confirmation === "clear"
      ? t("Clear DNS query history?")
      : confirmation === "stop"
        ? t("DNS query history will be deleted for all viewers, and its memory will be freed.")
        : t(
            "History storage will use up to 1 MiB of RAM, with additional memory for streaming and the interface. Recording continues after closing this page until stopped or the service restarts.",
          ),
  );

  function confirmAction() {
    const action = confirmation;
    confirmation = null;
    if (action === "clear") void clearHistory();
    else if (action) void setRecording(action === "start");
  }

  let captureFailed = $state(false);
  let loading = $state(false);
  let clearing = $state(false);
  let failed = $state(false);
  let clearFailed = $state(false);
  let paused = $state(false);
  let scrolledAway = $state(false);
  let visible = $state(false);
  let streamState = $state<StreamState>("connecting");

  let requestGeneration = 0;
  let mounted = false;

  function setScrolledAway(away: boolean) {
    scrolledAway = away;
    if (!away && !paused) buffer.release();
  }

  function showNew() {
    paused = false;
    buffer.release();
  }
  // A capture/clear failure is more actionable than a transport failure. Keep
  // one status message while any confirmed query rows remain available below.
  const errorMessage = $derived(
    captureFailed
      ? t("Failed to change DNS recording")
      : clearFailed
        ? t("Failed to clear DNS queries")
        : failed
          ? streamState === "unavailable"
            ? t("DNS history unavailable; DNS forwarding is still running.")
            : t("Failed to load DNS queries")
          : "",
  );
  onMount(() => {
    mounted = true;
    const updateVisibility = () => (visible = !document.hidden);
    updateVisibility();
    document.addEventListener("visibilitychange", updateVisibility);
    return () => {
      mounted = false;
      requestGeneration++;
      document.removeEventListener("visibilitychange", updateVisibility);
    };
  });

  // Status subscriptions are read-only: GET/SSE never enables collection.
  $effect(() => {
    const accessToken = token.current;
    if (!active || !visible || paused || clearing || changing) return;
    const generation = ++requestGeneration;
    const history = untrack(() =>
      createDnsHistory({ queries: buffer.latest, capacity, capture, clientNames }),
    );
    let frame = 0;
    let replaceView = false;
    const publish = () => {
      frame = 0;
      if (generation !== requestGeneration) return;
      const view = history.view();
      if (replaceView) buffer.replace(view.queries, view.capacity);
      else buffer.update(view.queries, view.capacity, scrolledAway);
      replaceView = false;
      capacity = view.capacity;
      capture = view.capture;
      clientNames = view.clientNames;
    };
    const stop = untrack(() =>
      subscribeDnsQueries({
        url: `${API_BASE}/system/dns/stream`,
        token: accessToken || "",
        onEvent: (event) => {
          if (generation !== requestGeneration) return;
          history.ingest(event);
          if (event.event === "snapshot" || event.event === "clear") replaceView = true;
          if (event.event === "capture") {
            // ingest has validated this payload. A reset must also discard a held view.
            const state = JSON.parse(event.data) as CaptureState;
            if (!state.enabled || state.capacity !== capacity) replaceView = true;
          }
          if (!frame) frame = requestAnimationFrame(publish);
        },
        onState: (state) => {
          if (generation !== requestGeneration) return;
          streamState = state;
          loading = state === "connecting";
          failed = state === "reconnecting" || state === "unavailable";
        },
        onUnauthorized: requireAuthentication,
      }),
    );
    return () => {
      requestGeneration++;
      cancelAnimationFrame(frame);
      stop();
      loading = false;
    };
  });

  async function setRecording(enabled: boolean) {
    if (changing || clearing) return;
    requestGeneration++;
    changing = true;
    captureFailed = false;
    clearFailed = false;
    try {
      const result = await fetcher<unknown>("/system/dns/capture", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled }),
        silent: true,
        timeoutMs: 8000,
      });
      if (!mounted) return;
      capture = parseCaptureState(result);
      capacity = capture.capacity;
      buffer.clear();
      paused = false;
    } catch {
      if (mounted) captureFailed = true;
    } finally {
      if (mounted) changing = false;
    }
  }
  async function clearHistory() {
    if (clearing || changing) return;
    requestGeneration++;
    loading = false;
    clearing = true;
    clearFailed = false;
    captureFailed = false;
    try {
      const result = await fetcher<Partial<CaptureState> & { cleared: boolean }>(
        "/system/dns/queries",
        { method: "DELETE", silent: true, timeoutMs: 8000 },
      );
      if (!mounted) return;
      buffer.clear();
      failed = false;
      if (typeof result.enabled === "boolean") capture = parseCaptureState(result);
    } catch {
      if (mounted) clearFailed = true;
    } finally {
      if (mounted) clearing = false;
    }
  }
</script>

<GenericDialog
  open={confirmation !== null}
  title={confirmation === "start"
    ? t("Enable DNS recording?")
    : confirmation === "stop"
      ? `${t("Stop recording")}?`
      : confirmationLabel}
  maxWidth={480}
  on:close={() => (confirmation = null)}
  on:submit={confirmAction}
>
  <p slot="body" class="confirmation-message">{confirmationMessage}</p>
  <div slot="actions" class="confirmation-actions">
    <Button onclick={() => (confirmation = null)}>{t("Cancel")}</Button>
    <Button class="accent" onclick={confirmAction}>{confirmationLabel}</Button>
  </div>
</GenericDialog>

<section
  id="dns"
  class="dns-query-log"
  aria-labelledby="dns-query-title"
  aria-busy={loading || clearing || changing}
  use:section={() => ({
    dirty: false,
    canSave: false,
    onSave: async () => {},
    hideSave: true,
    contextAction: {
      label: capture?.enabled ? t("Stop recording") : t("Start recording"),
      icon: capture?.enabled ? "stop" : "record",
      pressed: capture?.enabled ?? false,
      disabled: changing || clearing || streamState === "unavailable",
      onclick: () => (confirmation = capture?.enabled ? "stop" : "start"),
    },
  })}
>
  <h2 id="dns-query-title" class="sr-only">{t("DNS queries")}</h2>
  <JournalPanel
    {active}
    {queries}
    {clientNames}
    {paused}
    timeline={groupDnsBursts}
    recording={capture?.enabled ?? true}
    dropped={capture?.dropped}
    busy={changing || clearing}
    onpause={() => (paused = !paused)}
    clearLabel={t("Clear history")}
    onclear={() => (confirmation = "clear")}
    buffer={{ count: buffer.pending.length, show: showNew, setScrolledAway }}
    searchLabel={t("Search domain")}
    placeholder={t("Search domains...")}
    emptyText={t("No DNS queries captured yet")}
    noMatches={t("No matching DNS queries")}
    notice={errorMessage
      ? { variant: "error", text: errorMessage }
      : capture && !capture.enabled
        ? {
            variant: "empty",
            text: t("DNS recording is off"),
            subtitle: t("No DNS history is collected until you start recording."),
          }
        : !queries.length && loading
          ? { variant: "loading", text: t("Loading DNS queries...") }
          : undefined}
    rules={{
      groups: groupsStore?.data ?? [],
      busy: !groupsStore?.dataLoaded || groupsStore.saving || groupsStore.importPending,
      open: onOpenRule,
      add: journalRuleAdder(groupsStore, defaultRule),
    }}
  >
    {#snippet result(row)}
      {#if row.match_id}
        {@const panelId = row.match_id}
        {@const match = matches.get(panelId)}
        {@const ruleId = row.match_rule_id}
        <MatchBadge
          name={match?.name || panelId}
          onclick={match && ruleId ? () => onOpenRule(panelId, ruleId) : undefined}
          title={t("Go to rule")}
          color={match?.color}
          subscription={match?.subscription}
        />
      {/if}
    {/snippet}
  </JournalPanel>
</section>

<style>
  .confirmation-message {
    margin: 0;
    color: var(--text-2);
    font: 400 var(--text-body) / var(--line-height-body) var(--font);
  }
  .confirmation-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 0.5rem;
    margin-top: 0.5rem;
  }

  .dns-query-log {
    min-width: 0;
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
    border: 0;
  }
</style>
