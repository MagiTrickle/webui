import { interfaces } from "../../shared/data/interfaces.svelte";

import { randomDarkishColor } from "../../shared/utils/colors";
import { randomId } from "../../shared/utils/id";
import { DEFAULT_GROUP_PRIORITY } from "../../shared/utils/priority";
import type { Group, Rule } from "../types";

export { randomId };

export function defaultGroup(): Group {
  return {
    enable: true,
    priority: DEFAULT_GROUP_PRIORITY,
    id: randomId(),
    interface: interfaces.list.at(0)?.id ?? "",
    name: "",
    color: randomDarkishColor(),
    rules: [],
  };
}

export function defaultRule(): Rule {
  return {
    enable: true,
    id: randomId(),
    name: "",
    rule: "",
    type: "namespace",
  };
}
