<script lang="ts">
  import { t } from "../../../../shared/data/locale.svelte";
  import MatchBadge from "./MatchBadge.svelte";

  import { LayoutList, RSS } from "../../../../shared/components/ui/icons";
  import { dnsTypeColor } from "../../../../shared/utils/dns-type";
  import type { JournalEntry } from "../types";

  type Props = { entry: JournalEntry };
  let { entry }: Props = $props();
</script>

<dl>
  <dt>{t("Domain")}</dt>
  <dd>{entry.name}</dd>
  <dt>{t("Client")}</dt>
  <dd>{entry.client || "—"} · {entry.network.toUpperCase()}</dd>

  <dt>{t("Response")}</dt>
  <dd>
    {entry.rcode}
    {#if entry.droppedAAAA}
      · <span class="muted">{t("AAAA records were dropped")}</span>
    {/if}
  </dd>

  {#if entry.answers.length}
    <dt>{t("Answers")}</dt>
    <dd>
      <ul class="answers">
        {#each entry.answers as answer}
          <li>
            <span class="answer-name">{answer.name}</span>
            <span class="answer-type" style:color={dnsTypeColor(answer.type)}>{answer.type}</span>
            <span class="answer-value">{answer.value}</span>
            <span class="muted">TTL {answer.ttl}</span>
          </li>
        {/each}
      </ul>
    </dd>
  {/if}

  <dt>{t("Rules")}</dt>
  <dd>
    {#if !entry.matches.length}
      <span class="muted">{t("No group matched: the traffic goes the default route")}</span>
    {:else}
      <ul class="matches">
        {#each entry.matches.toReversed() as match, index}
          <li class:overridden={index > 0}>
            <span class="match-kind">
              {#if match.kind === "group"}
                <LayoutList size={14} />
              {:else}
                <RSS size={14} strokeWidth={3} />
              {/if}
            </span>
            <MatchBadge {match} struck={index > 0} />
            <span class="rule"><span class="muted">{match.ruleType}</span> {match.rule}</span>
            {#if match.domain !== entry.name}
              <span class="muted">{t("via")} {match.domain}</span>
            {/if}
            <span class="verdict">{index === 0 ? t("applied") : t("overridden")}</span>
          </li>
        {/each}
      </ul>
    {/if}
  </dd>
</dl>

<style>
  .muted {
    color: var(--text-2);
  }
  dl {
    display: grid;
    grid-template-columns: 6.5rem minmax(0, 1fr);
    gap: 0.35rem 0.8rem;
    margin: 0;
  }

  dt {
    color: var(--text-2);
  }

  dd {
    margin: 0;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .answers li {
    display: flex;
    flex-wrap: wrap;
    gap: 0 0.6rem;
  }

  .answer-type {
    color: var(--accent);
  }

  .matches li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.25rem 0.6rem;
  }

  .match-kind {
    display: flex;
    color: var(--text-2);
  }

  .matches li.overridden .rule {
    color: var(--text-2);
  }

  .verdict {
    font-size: 0.75rem;
    color: var(--green);
  }

  .matches li.overridden .verdict {
    color: var(--text-2);
  }

  @media (max-width: 700px) {
    dl {
      grid-template-columns: minmax(0, 1fr);
    }
    dt {
      margin-top: var(--space-1);
    }
  }
</style>
