<script lang="ts">
  import { createClientNames } from "#magitrickle/keenetic";
  import { onDestroy, untrack } from "svelte";

  import Button from "../../../shared/components/ui/Button.svelte";
  import Select from "../../../shared/components/ui/Select.svelte";
  import { t } from "../../../shared/data/locale.svelte";
  import JournalPanel from "../../../shared/modules/journal/JournalPanel.svelte";
  import { RecordingControls } from "../../../shared/modules/journal/recording.svelte";
  import { settingsSection } from "../../../shared/modules/settings/section-controls.svelte";
  import { navigation } from "../../data/navigation.svelte";
  import JournalDetails from "./components/JournalDetails.svelte";
  import MatchBadge from "./components/MatchBadge.svelte";
  import { entryMatchesQuery, JournalStore, type MatchFilter } from "./journal.svelte";

  import { journalRuleAdder } from "../../../shared/modules/journal/data";
  import { defaultRule } from "../../utils/defaults";

  type Props = { active: boolean };
  let { active }: Props = $props();

  const section = settingsSection();
  const store = new JournalStore();
  const clientNames = createClientNames();
  const controls = new RecordingControls((_, result) => store.applyChange(result));
  const recording = $derived(store.recording === true);
  let filter = $state<MatchFilter>("all");
  let pageVisible = $state(!document.hidden);
  const filterOptions = $derived([
    { value: "all", label: t("All queries") },
    { value: "matched", label: t("Routed to a group") },
    { value: "unmatched", label: t("Without a group") },
  ]);

  $effect(() => {
    const wanted = active && pageVisible && !controls.busy;
    untrack(() => store.setWanted(wanted));
  });
  $effect(() => {
    const isActive = active;
    untrack(() => clientNames?.setActive(isActive));
  });
  onDestroy(() => {
    store.destroy();
    clientNames?.destroy();
  });

  function showNew() {
    if (store.paused) store.togglePaused();
    store.releasePending();
  }

  const notice = $derived.by(() => {
    if (store.status === "unavailable")
      return { variant: "error" as const, text: t("Failed to load DNS queries") };
    if (store.status === "busy")
      return {
        variant: "error" as const,
        text: t("Too many open journals"),
        subtitle: t("Close the journal in other tabs"),
      };
    if (
      (recording || store.recording === null) &&
      !store.entries.length &&
      store.status !== "live" &&
      !store.pending.length
    )
      return {
        variant: "loading" as const,
        text: store.status === "reconnecting" ? t("Reconnecting...") : t("Connecting..."),
      };
    return undefined;
  });
</script>

<svelte:document onvisibilitychange={() => (pageVisible = !document.hidden)} />

<section
  id="dns"
  class="journal-page"
  aria-label={t("DNS queries")}
  aria-busy={controls.busy || store.status === "connecting"}
  use:section={() =>
    controls.section(recording, store.recording === null || store.status === "unavailable")}
>
  <JournalPanel
    {active}
    queries={store.entries}
    clientNames={clientNames?.names}
    matches={(row, text, added) =>
      entryMatchesQuery(row, text, filter, added, clientNames?.names.get(row.client))}
    searchLabel={t("Domain, client, IP or group...")}
    {recording}
    dropped={store.dropped}
    paused={store.paused}
    onpause={() => store.togglePaused()}
    {controls}
    buffer={{
      count: store.pending.length,
      show: showNew,
      setScrolledAway: (away) => store.setScrolledAway(away),
    }}
    {notice}
    status={store.status === "reconnecting" ? t("Reconnecting...") : undefined}
    ruleSource={({ entry }) => ({
      name: entry.name,
      aliases: entry.answers.filter((a) => a.type === "CNAME").map((a) => a.value),
      winner: entry.matches.at(-1),
    })}
    rules={{
      groups: navigation.groups?.data ?? [],
      subscriptions: navigation.subscriptions?.data ?? [],
      busy: navigation.isSaving || !navigation.groups?.dataLoaded,
      open: (groupId, ruleId) => navigation.focusGroupRule(groupId, ruleId),
      add: journalRuleAdder(navigation.groups, defaultRule),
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
    {#snippet result(row, toggle)}
      {@const matches = row.entry.matches}
      <MatchBadge match={matches[matches.length - 1]} />
      {#if matches.length > 1}
        <Button small class="more" title={t("Also matched, but overridden")} onclick={toggle}
          >+{matches.length - 1}</Button
        >
      {/if}
    {/snippet}
    {#snippet details(row, added)}<JournalDetails entry={row.entry} {added} />{/snippet}
  </JournalPanel>
</section>

<style>
  .journal-page :global(button.more) {
    font-size: var(--text-caption);
    padding: var(--space-1);
  }
</style>
