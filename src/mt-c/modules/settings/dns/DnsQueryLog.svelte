<script lang="ts">
  import { onMount, untrack } from "svelte";

  import { requireAuthentication, token } from "../../../../shared/data/auth.svelte";
  import { locales, t } from "../../../../shared/data/locale.svelte";
  import { JournalBuffer } from "../../../../shared/modules/journal/buffer.svelte";
  import JournalPanel from "../../../../shared/modules/journal/JournalPanel.svelte";
  import MatchBadge from "../../../../shared/modules/journal/MatchBadge.svelte";
  import { RecordingControls } from "../../../../shared/modules/journal/recording.svelte";
  import { settingsSection } from "../../../../shared/modules/settings/section-controls.svelte";
  import type { GroupsStore } from "../../groups/groups.svelte";
  import type { SubscriptionsStore } from "../../subscriptions/subscriptions.svelte";

  import { journalRuleAdder } from "../../../../shared/modules/journal/data";
  import { API_BASE } from "../../../../shared/utils/fetcher";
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
  const recording = $derived(capture?.enabled ?? true);
  const controls = new RecordingControls((action, result) => {
    if (action === "clear") {
      if (result && typeof result === "object" && "enabled" in result)
        capture = parseCaptureState(result);
    } else {
      capture = parseCaptureState(result);
      capacity = capture.capacity;
      paused = false;
    }
    buffer.clear();
    failed = false;
  });

  let loading = $state(false);
  let failed = $state(false);
  let paused = $state(false);
  let scrolledAway = $state(false);
  let visible = $state(false);
  let streamState = $state<StreamState>("connecting");

  let requestGeneration = 0;

  function setScrolledAway(away: boolean) {
    scrolledAway = away;
    if (!away && !paused) buffer.release();
  }

  function showNew() {
    paused = false;
    buffer.release();
  }
  const errorMessage = $derived(
    streamState === "unavailable"
      ? t("DNS history unavailable; DNS forwarding is still running.")
      : t("Failed to load DNS queries"),
  );
  onMount(() => {
    const updateVisibility = () => (visible = !document.hidden);
    updateVisibility();
    document.addEventListener("visibilitychange", updateVisibility);
    return () => {
      requestGeneration++;
      document.removeEventListener("visibilitychange", updateVisibility);
    };
  });

  // Status subscriptions are read-only: GET/SSE never enables collection.
  $effect(() => {
    const accessToken = token.current;
    if (!active || !visible || paused || controls.busy) return;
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
</script>

<section
  id="dns"
  class="dns-query-log"
  aria-labelledby="dns-query-title"
  aria-busy={loading || controls.busy}
  use:section={() => controls.section(!!capture?.enabled, streamState === "unavailable")}
>
  <h2 id="dns-query-title" class="sr-only">{t("DNS queries")}</h2>
  <JournalPanel
    {active}
    {queries}
    {clientNames}
    {paused}
    timeline={groupDnsBursts}
    {recording}
    dropped={capture?.dropped}
    {controls}
    onpause={() => (paused = !paused)}
    startMessage={t(
      "History storage will use up to 1 MiB of RAM, with additional memory for streaming and the interface. Recording continues after closing this page until stopped or the service restarts.",
    )}
    buffer={{ count: buffer.pending.length, show: showNew, setScrolledAway }}
    searchLabel={t("Search domain")}
    placeholder={t("Search domains...")}
    notice={failed
      ? { variant: "error", text: errorMessage }
      : recording && !queries.length && loading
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
