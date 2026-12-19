import { array, fallback, object, optional, parse, string, type InferOutput } from "valibot";

import { groupFields, RuleSchema, subscriptionFields } from "../shared/schemas";

export function parseConfig(json: string): Config {
  return parse(ConfigSchema, JSON.parse(json));
}

export type Rule = InferOutput<typeof RuleSchema>;

const GroupSchema = object({
  ...groupFields,
  rules: array(RuleSchema),
});
export type Group = InferOutput<typeof GroupSchema>;

export type SubscriptionRule = Rule;

const SubscriptionSchema = object({
  ...subscriptionFields,
  fetchInterface: fallback(optional(string()), ""),
  rules: optional(array(RuleSchema), () => []),
});
export type Subscription = InferOutput<typeof SubscriptionSchema>;

const ConfigSchema = object({
  groups: optional(array(GroupSchema), () => []),
  subscriptions: optional(array(SubscriptionSchema), () => []),
});
export type Config = InferOutput<typeof ConfigSchema>;

export { RULE_TYPES, type Interfaces } from "../shared/types";
