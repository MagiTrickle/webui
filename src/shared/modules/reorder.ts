import { tick } from "svelte";

const running = new WeakMap<HTMLElement, Animation>();
const selector = ".group-list .rule[data-uuid]";

/** Match by rule ID so a move between groups can animate across recreated DOM nodes. */
function captureRuleMove(movingRuleId: string) {
  if (typeof document === "undefined" || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return async () => {};
  }

  const nodes = [...document.querySelectorAll<HTMLElement>(selector)];
  const before = new Map(
    nodes
      .filter((node) => node.getClientRects().length)
      .map((node) => [node.dataset.uuid, node.getBoundingClientRect()]),
  );
  for (const node of nodes) running.get(node)?.cancel();

  return async () => {
    await tick();
    const targets = [...document.querySelectorAll<HTMLElement>(selector)]
      .filter((node) => node.getClientRects().length)
      .map((node) => ({ node, rect: node.getBoundingClientRect() }));

    for (const { node, rect } of targets) {
      const previous = before.get(node.dataset.uuid);
      if (!previous) continue;
      const x = previous.left - rect.left;
      const y = previous.top - rect.top;
      if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5) continue;

      const zIndex = node.dataset.uuid === movingRuleId ? "2" : "1";
      const animation = node.animate(
        [
          { transform: `translate(${x}px, ${y}px)`, zIndex },
          { transform: "translate(0, 0)", zIndex },
        ],
        { duration: 200, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
      );
      running.set(node, animation);
    }
  };
}

type Edge = "before" | "after";

export function movePanel<T>(panels: T[], from: number, to: number, edge: Edge) {
  if (!panels[from] || (from === to && edge === "before")) return false;
  const [panel] = panels.splice(from, 1);
  const slot = edge === "after" ? to + 1 : to;
  panels.splice(Math.max(0, from < slot ? slot - 1 : slot), 0, panel);
  return true;
}

export function moveRule<R extends { id: string }>(
  source: R[],
  from: number,
  target: R[],
  to: number,
  targetId: string | undefined,
  edge: Edge,
) {
  if (!source.length) return;
  const index = Math.max(0, Math.min(from, source.length - 1));
  const animate = captureRuleMove(source[index].id);
  const [rule] = source.splice(index, 1);
  let anchor = targetId ? target.findIndex((item) => item.id === targetId) : -1;
  if (anchor === -1 && target.length) {
    anchor = Math.max(0, Math.min(to, target.length - 1));
    if (source === target && index < anchor) anchor--;
  }
  const slot =
    anchor < 0 ? (edge === "after" ? target.length : 0) : anchor + (edge === "after" ? 1 : 0);
  target.splice(slot, 0, rule);
  void animate();
  return rule;
}
