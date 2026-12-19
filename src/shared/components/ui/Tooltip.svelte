<script lang="ts">
  import { onDestroy, untrack, type Snippet } from "svelte";

  import { hide, show, updateFor } from "../../lib/tooltip/tooltip.svelte";

  let { value, children }: { value: string; children: Snippet } = $props();
  let triggerEl: HTMLElement;
  let hovered = false;
  let focused = false;

  $effect(() => {
    const anchor = triggerEl,
      text = value;
    untrack(() => updateFor(anchor, text));
  });

  function focusIn(event: FocusEvent) {
    if (!(event.target instanceof HTMLElement) || !event.target.matches(":focus-visible")) return;
    focused = true;
    void show(triggerEl, value, true);
  }

  function focusOut(event: FocusEvent) {
    // Moving between controls inside the same trigger is not a dismissal.
    if (event.relatedTarget instanceof Node && triggerEl.contains(event.relatedTarget)) return;
    focused = false;
    if (hovered) void show(triggerEl, value);
    else hide(triggerEl);
  }

  onDestroy(() => hide(triggerEl));
</script>

<div
  role="presentation"
  data-tooltip-trigger
  data-value={value}
  bind:this={triggerEl}
  style:display="inline-flex"
  onpointerenter={(event) => {
    if (event.pointerType === "touch") return;
    hovered = true;
    void show(triggerEl, value, focused);
  }}
  onpointerleave={() => {
    hovered = false;
    if (!focused) hide(triggerEl);
  }}
  onfocusin={focusIn}
  onfocusout={focusOut}
>
  {@render children()}
</div>
