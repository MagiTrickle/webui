<script lang="ts">
  import { onDestroy, untrack } from "svelte";

  import Button from "../../../shared/components/ui/Button.svelte";
  import ContextActionIcon from "../../../shared/components/ui/ContextActionIcon.svelte";
  import SectionDescription from "../../../shared/components/ui/SectionDescription.svelte";
  import Select from "../../../shared/components/ui/Select.svelte";
  import { t } from "../../../shared/data/locale.svelte";
  import JournalPanel from "../../../shared/modules/journal/JournalPanel.svelte";
  import PageToolbar from "../../components/layout/PageToolbar.svelte";
  import { navigation } from "../../data/navigation.svelte";
  import JournalDetails from "./components/JournalDetails.svelte";
  import MatchBadge from "./components/MatchBadge.svelte";
  import { entryMatchesQuery, JournalStore, type MatchFilter } from "./journal.svelte";

  import { defaultRule } from "../../utils/defaults";

  const store = new JournalStore();
  let recording = $state(false);
  let filter = $state<MatchFilter>("all");
  let pageVisible = $state(!document.hidden);
  const active = $derived(navigation.activeTab === "journal");
  const filterOptions = $derived([
    { value: "all", label: t("All queries") },
    { value: "matched", label: t("Routed to a group") },
    { value: "unmatched", label: t("Without a group") },
  ]);

  $effect(() => {
    const wanted = recording && active && pageVisible;
    untrack(() => store.setWanted(wanted));
  });
  onDestroy(() => store.destroy());

  function showNew() {
    if (store.paused) store.togglePaused();
    store.releasePending();
  }

  function toggleRecording() {
    recording = !recording;
    if (!recording) {
      store.setWanted(false);
      showNew();
    }
  }

  const notice = $derived.by(() => {
    if (!recording && !store.entries.length)
      return {
        variant: "neutral" as const,
        text: t("DNS recording is off"),
        subtitle: t("Start recording to load recent queries and follow new ones."),
      };
    if (store.status === "disabled")
      return {
        variant: "neutral" as const,
        text: t("DNS journal is disabled"),
        subtitle: t("Set app.dnsJournal.size in the config"),
      };
    if (store.status === "busy")
      return {
        variant: "error" as const,
        text: t("Too many open journals"),
        subtitle: t("Close the journal in other tabs"),
      };
    if (recording && !store.entries.length && store.status !== "live" && !store.pending.length)
      return {
        variant: "loading" as const,
        text: store.status === "reconnecting" ? t("Reconnecting...") : t("Connecting..."),
      };
    return undefined;
  });
</script>

<svelte:document onvisibilitychange={() => (pageVisible = !document.hidden)} />

<div class="journal-page">
  <PageToolbar sticky={false}>
    {#snippet search()}
      <h2>{t("DNS queries")}</h2>
    {/snippet}
    {#snippet actions()}
      <Button type="button" class="record" aria-pressed={recording} onclick={toggleRecording}>
        <ContextActionIcon mode={recording ? "stop" : "record"} />
        {recording ? t("Stop recording") : t("Start recording")}
      </Button>
    {/snippet}
  </PageToolbar>
  <SectionDescription
    >{t(
      "Recording and clearing only affect this tab. The server keeps its history.",
    )}</SectionDescription
  >
  <JournalPanel
    {active}
    queries={store.entries}
    timeline={(queries) => queries}
    matches={(row, text) => entryMatchesQuery(row, text, filter)}
    searchLabel={t("Domain, client, IP or group...")}
    {recording}
    paused={store.paused}
    onpause={() => store.togglePaused()}
    clearLabel={t("Clear (only in this tab)")}
    onclear={() => store.clear()}
    buffer={{
      count: store.pending.length,
      show: showNew,
      setScrolledAway: (away) => store.setScrolledAway(away),
    }}
    {notice}
    emptyText={t("No DNS queries yet")}
    status={!recording
      ? t("Recording stopped")
      : store.status === "reconnecting"
        ? t("Reconnecting...")
        : ""}
    ruleSource={({ entry }) => {
      const winner = entry.matches.at(-1);
      return {
        name: entry.name,
        aliases: entry.answers.filter((a) => a.type === "CNAME").map((a) => a.value),
        winnerId: winner?.kind === "group" ? winner.id : undefined,
      };
    }}
    rules={{
      groups: navigation.groups?.data ?? [],
      dirty: navigation.groupsDirty,
      busy: navigation.isSaving || !navigation.groups?.dataLoaded,
      canSave: navigation.canSave,
      save: () => navigation.saveAll(),
      add: async (index, type, rule) => {
        await navigation.groups?.addRuleToGroup(index, { ...defaultRule(), type, rule });
      },
    }}
  >
    {#snippet matchFilter()}
      <Select
        bounded
        class="filter"
        options={filterOptions}
        bind:selected={filter}
        ariaLabel={t("Filter")}
      />
    {/snippet}
    {#snippet typeCell(row)}{row.entry.type}{/snippet}
    {#snippet result(row, toggle)}
      {@const matches = row.entry.matches}
      <MatchBadge match={matches[matches.length - 1]} />
      {#if matches.length > 1}
        <Button small class="more" title={t("Also matched, but overridden")} onclick={toggle}
          >+{matches.length - 1}</Button
        >
      {/if}
    {/snippet}
    {#snippet details(row)}<JournalDetails entry={row.entry} />{/snippet}
  </JournalPanel>
</div>

<style>
  h2 {
    font-size: 1.15rem;
    font-weight: 500;
    margin: 0;
    line-height: var(--control-height);
  }
  @media (max-width: 570px) {
    h2 {
      font-size: var(--text-body);
    }
    .journal-page :global(button.record) {
      font-size: var(--text-small);
      padding-inline: var(--space-2);
    }
  }
  .journal-page :global(button.record) {
    gap: var(--space-2);
    color: var(--text);
  }
  .journal-page :global(button.record[aria-pressed="true"] svg) {
    color: var(--red);
  }
  .journal-page :global(button.more) {
    font-size: var(--text-caption);
    padding: var(--space-1);
  }
</style>
