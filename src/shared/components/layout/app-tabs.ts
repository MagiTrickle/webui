import { persistedState } from "../../utils/persisted-state.svelte";

import { Globe, Route, Settings } from "../ui/icons";

type RoutingSection = "groups" | "subscriptions";

export function createAppTabs({ hosts = false } = {}) {
  const items = [
    { value: "routing", label: "Routing", icon: Route },
    ...(hosts ? [{ value: "hosts", label: "Domain addresses", icon: Globe }] : []),
    { value: "settings", label: "Settings", icon: Settings },
  ];
  const active = persistedState("active_tab", "routing");
  const routing = persistedState("routing_tab", "groups");

  // Older versions stored Groups and Subscriptions as top-level tabs.
  if (active.current === "groups" || active.current === "subscriptions")
    routing.current = active.current;
  if (routing.current !== "subscriptions") routing.current = "groups";
  if (!items.some((tab) => tab.value === active.current)) active.current = "routing";

  return {
    items,
    active,
    routing,
    openRouting(section: RoutingSection) {
      routing.current = section;
      active.current = "routing";
    },
  };
}

export type AppTabs = ReturnType<typeof createAppTabs>;
