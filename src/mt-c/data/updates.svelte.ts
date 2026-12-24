import { createUpdatesStore } from "../../shared/modules/updates/store.svelte";

import { MTC_UPDATE_CONFIG } from "../modules/updates/releases";

export const updatesStore = createUpdatesStore(MTC_UPDATE_CONFIG);
