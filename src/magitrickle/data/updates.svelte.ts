import { createUpdatesStore } from "../../shared/modules/updates/store.svelte";

import type { UpdateConfig } from "../../shared/modules/updates/releases";

export const MAGITRICKLE_UPDATE_CONFIG: UpdateConfig = {
  repo: "MagiTrickle/MagiTrickle",
  packagePrefix: "magitrickle",
  storagePrefix: "magitrickle",
  allowPrereleaseTags: true,
  devBadge: true,
  autoReload: true,
};

export const updatesStore = createUpdatesStore(MAGITRICKLE_UPDATE_CONFIG);
