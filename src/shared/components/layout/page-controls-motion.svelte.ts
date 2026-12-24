import { getContext, setContext, untrack } from "svelte";

const PAGE_CONTROLS_MOTION = Symbol("page-controls-motion");

type Actions = {
  hideSave: boolean;
  hideImport?: boolean;
  hideExport?: boolean;
  hasAdd?: boolean;
  iconMode?: "add" | "record" | "stop";
};

type History = { previous?: Actions };

export function initPageControlsMotion() {
  setContext<History>(PAGE_CONTROLS_MOTION, {});
}

export function pageControlsMotion(active: () => boolean, actions: () => Actions) {
  const history = getContext<History | undefined>(PAGE_CONTROLS_MOTION);
  let current = $state.raw(untrack(actions));
  let resetting = $state(true);

  $effect(() => {
    if (!active()) {
      resetting = true;
      return;
    }
    // Tabs keep their own toolbars mounted. Start from the last visible row
    // only once per activation, even if capture state arrives in between frames.
    current = history?.previous ?? untrack(actions);
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        resetting = false;
      });
    });
    return () => cancelAnimationFrame(frame);
  });

  $effect(() => {
    if (!active()) return;
    const next = actions();
    if (history) history.previous = next;
    if (!resetting) current = next;
  });

  return {
    get current() {
      return current;
    },
    get resetting() {
      return resetting;
    },
  };
}
