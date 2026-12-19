import { boolean, fallback, length, number, object, optional, pipe, regex, string } from "valibot";

import { randomId } from "./utils/id";

// Generate an ID for each missing value, including rules from the same import.
const id = fallback(pipe(string(), length(8), regex(/^[0-9a-f]{8}/)), () => randomId());
const enable = fallback(boolean(), true);

export const RuleSchema = object({
  enable,
  id,
  rule: string(),
  type: fallback(string(), "namespace"),
});

const common = { id, name: fallback(string(), ""), interface: string(), enable };
export const groupFields = {
  ...common,
  color: fallback(optional(string()), "#ffffff"),
};

export const subscriptionFields = {
  ...common,
  url: string(),
  lastUpdate: fallback(optional(number()), 0),
  interval: fallback(optional(number()), 86400),
};
