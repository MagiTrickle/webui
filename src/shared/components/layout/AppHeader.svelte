<script lang="ts">
  import { Tabs } from "bits-ui";
  import type { Snippet } from "svelte";
  import { innerWidth } from "svelte/reactivity/window";

  import { t } from "../../data/locale.svelte";
  import HeaderSettings from "./HeaderSettings.svelte";

  import { Menu } from "../ui/icons";

  type Tab = { value: string; label: string; icon: typeof Menu };

  let { tabs, children }: { tabs: Tab[]; children: Snippet } = $props();
  let button: HTMLButtonElement;
  let open = $state(false);
  let crowded = $state(false);
  const compact = $derived(open || crowded || (innerWidth.current ?? 0) <= 700);

  function fitTabs(panel: HTMLDivElement) {
    const space = panel.parentElement!;
    const observer = new ResizeObserver(() => {
      crowded = panel.getBoundingClientRect().width > space.getBoundingClientRect().width;
    });
    observer.observe(space);
    observer.observe(panel);
    return () => observer.disconnect();
  }

  function closeMenu() {
    open = false;
  }

  function onHeaderKeydown(event: KeyboardEvent) {
    // Focus already selects the tab. Bits UI consumes these keys without a click.
    if (open && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
      button.focus();
      return;
    }

    // Bits UI looks for triggers across the entire root, including nested tab lists.
    // Keep wrapping and End within the header and let it handle adjacent tabs.
    const list = event.currentTarget as HTMLElement;
    const first = list.firstElementChild as HTMLElement;
    const last = list.lastElementChild as HTMLElement;
    const toLast = event.key === "End" || (event.key === "ArrowLeft" && event.target === first);
    const toFirst = event.key === "ArrowRight" && event.target === last;
    if (!toLast && !toFirst) return;
    event.preventDefault();
    event.stopPropagation();
    (toLast ? last : first).focus();
  }

  function onKeydown(event: KeyboardEvent) {
    if (open && event.key === "Escape") {
      closeMenu();
      button.focus();
    }
  }
</script>

<svelte:window onresize={closeMenu} onkeydown={onKeydown} />

<nav>
  <div class="nav-left" class:compact>
    <button
      bind:this={button}
      type="button"
      class="mobile-dropdown-btn"
      aria-label={t(open ? "Close menu" : "Open menu")}
      aria-expanded={open}
      onclick={() => (open = !open)}
    >
      <Menu size={24} />
    </button>

    <div class="tabs-panel" class:open {@attach fitTabs}>
      <Tabs.List onkeydowncapture={onHeaderKeydown}>
        {#each tabs as tab (tab.value)}
          <Tabs.Trigger value={tab.value} onclick={closeMenu}>
            <tab.icon size={24} aria-hidden="true" />
            {t(tab.label)}
          </Tabs.Trigger>
        {/each}
      </Tabs.List>
    </div>
  </div>

  <HeaderSettings {children} />
</nav>

<style>
  nav {
    display: grid;
    grid-template-columns: minmax(2.5rem, 1fr) minmax(0, max-content);
    gap: 0.5rem;
    align-items: center;
    position: relative;
  }

  .nav-left {
    display: flex;
    align-items: center;
    overflow: clip;
  }

  .mobile-dropdown-btn,
  .tabs-panel :global([data-tabs-trigger]) {
    align-items: center;
    padding: 0.5rem;
    border: 0;
    border-bottom: 2px solid transparent;
    font: 1.5rem var(--font);
    background: transparent;
    cursor: pointer;
  }

  .mobile-dropdown-btn {
    display: none;
    color: var(--text);
    -webkit-tap-highlight-color: transparent;
  }

  .compact .mobile-dropdown-btn {
    display: flex;
    flex: none;
  }

  @media (width > 700px) {
    .mobile-dropdown-btn {
      box-sizing: content-box;
      min-height: 1lh;
    }
  }

  @media (max-width: 700px) {
    .mobile-dropdown-btn {
      border-bottom: 0;
    }
  }

  .tabs-panel {
    flex: none;
    z-index: 10;
  }

  /* Keep the full row measurable when the menu is closed. */
  .compact .tabs-panel:not(.open) {
    height: 0;
    visibility: hidden;
  }

  .tabs-panel :global([data-tabs-list]) {
    display: flex;
    gap: 1rem;
  }

  .tabs-panel :global([data-tabs-trigger]) {
    color: var(--text-2);
    display: flex;
    gap: 0.5rem;
    white-space: nowrap;
    transition:
      color 0.2s,
      border-color 0.2s;
  }

  .tabs-panel :global([data-tabs-trigger][data-state="active"]) {
    color: var(--blue-light-extra);
    border-color: var(--blue-light-extra);
  }

  .tabs-panel :global([data-tabs-trigger]:hover) {
    color: var(--text);
  }

  .tabs-panel.open {
    position: absolute;
    inset: 100% 0 auto;
    background: var(--bg-dark);
    border-block: 1px solid var(--border-light);
    padding: 1rem 0.7rem;
    transition:
      opacity 160ms ease,
      transform 160ms ease;
  }

  @starting-style {
    .tabs-panel.open {
      transform: translateY(-10px);
      opacity: 0;
    }
  }

  .open :global([data-tabs-list]) {
    flex-direction: column;
    gap: 1.2rem;
  }

  .open :global([data-tabs-trigger]) {
    font-weight: 500;
    border-bottom: none;
    padding: 0;
    gap: 0.8rem;
    line-height: 1;
  }

  button :global(path) {
    vector-effect: non-scaling-stroke;
    transform-box: fill-box;
    transform-origin: center;
    transition:
      transform 170ms cubic-bezier(0.2, 0.8, 0.2, 1),
      opacity 110ms ease-out;
  }

  button[aria-expanded="false"] :global(path:nth-child(2)) {
    transition-delay: 60ms, 0ms;
  }

  button[aria-expanded="true"] :global(path:first-child) {
    transform: translateY(7px) rotate(45deg) scale(1.08);
  }

  button[aria-expanded="true"] :global(path:last-child) {
    transform: translateY(-7px) rotate(-45deg) scale(1.08);
  }

  button[aria-expanded="true"] :global(path:nth-child(2)) {
    opacity: 0;
    transform: scaleX(0);
  }

  @media (prefers-reduced-motion: reduce) {
    button :global(path),
    .tabs-panel.open {
      transition: none;
    }
  }
</style>
