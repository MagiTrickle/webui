<script lang="ts">
  import Tooltip from "../../../shared/components/ui/Tooltip.svelte";
  import { t } from "../../../shared/data/locale.svelte";

  import { isDev, version } from "../../../shared/build";
</script>

<div class="version">
  <Tooltip value={`${t("build")}: ${version}`}>
    <span class="version-text">{version}</span>
  </Tooltip>
  {#if isDev}
    <div class="under-construction">dev</div>
  {/if}
</div>

<style>
  .under-construction {
    background: repeating-linear-gradient(45deg, #ffcc00, #ffcc00 10px, #ff6600 10px, #ff6600 20px);
    color: black;
    font-weight: bold;
    padding: 4px 4px;
    border-radius: 4px;
    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
    flex: 0 0 auto;
    margin-left: 0.5rem;
    white-space: nowrap;
  }

  .version {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    flex: 1;
    min-width: 0;
  }

  .version :global(> *:first-child) {
    min-width: 0;
    display: block;
    overflow: hidden;
  }

  .version-text {
    display: block;
    font-size: smaller;
    color: var(--text-2);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    width: 100%;
  }
</style>
