<script lang="ts">
  import type { Snippet } from "svelte";

  import { authState, token } from "../../data/auth.svelte";
  import { locale, locales, t } from "../../data/locale.svelte";
  import InfoDialog from "../InfoDialog.svelte";
  import Button from "../ui/Button.svelte";
  import Tooltip from "../ui/Tooltip.svelte";

  import { Info, Locale, LogOut } from "../ui/icons";

  let { children }: { children: Snippet } = $props();
  let infoIsOpen = $state(false);

  const rotateLocale = () => {
    const keys = Object.keys(locales);
    const idx = keys.indexOf(locale.current);
    locale.current = keys[(idx + 1) % keys.length];
  };
  const flag = (key: string) => (key === "en" ? "🇺🇸" : key === "ru" ? "🇷🇺" : key);

  function logout() {
    token.reset();
  }
</script>

<div class="header-settings">
  {@render children()}

  <div class="info">
    <Tooltip value={t("About this app")}>
      <Button type="button" small onclick={() => (infoIsOpen = true)}>
        <div class="info-content">
          <Info size={16} />
          {t("About")}
        </div>
      </Button>
    </Tooltip>
  </div>

  <div class="locale">
    <Tooltip value={t("Change Locale")}>
      <Button type="button" small aria-label={t("Change Locale")} onclick={rotateLocale}>
        <div class="locale-content">
          <Locale size={16} />
          {flag(locale.current)}
        </div>
      </Button>
    </Tooltip>
  </div>

  {#if authState.enabled}
    <div class="logout">
      <Tooltip value={t("Logout")}>
        <Button type="button" small aria-label={t("Logout")} onclick={logout}>
          <LogOut size={20} />
        </Button>
      </Tooltip>
    </div>
  {/if}
</div>

<InfoDialog bind:open={infoIsOpen} />

<style>
  .header-settings {
    display: flex;
    align-items: center;
    gap: 0.8rem;
    min-width: 0;
  }

  .locale,
  .logout,
  .info {
    display: flex;
    align-items: center;
    flex: 0 0 auto;
  }

  .logout :global(button),
  .locale :global(button),
  .info :global(button) {
    background: var(--bg-light);
    border-radius: 0.5rem;
    height: 35px;
  }

  .locale :global(button) {
    width: 55px;
  }

  .locale-content,
  .info-content {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    font-size: 1rem;
    line-height: 1;
  }

  .info-content {
    font-size: 0.85rem;
  }

  @media (max-width: 700px) {
    .header-settings {
      gap: 0.5rem;
    }
  }
</style>
