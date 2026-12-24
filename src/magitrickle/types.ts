import { array, fallback, object, optional, parse, string, type InferOutput } from "valibot";

import { groupFields, RuleSchema, subscriptionFields } from "../shared/schemas";
import {
  DEFAULT_GROUP_PRIORITY,
  DEFAULT_SUBSCRIPTION_PRIORITY,
  PrioritySchema,
} from "../shared/utils/priority";

export function parseConfig(json: string): Config {
  return parse(ConfigSchema, JSON.parse(json));
}

export type Rule = InferOutput<typeof RuleSchema>;

const GroupSchema = object({
  ...groupFields,
  priority: optional(PrioritySchema, DEFAULT_GROUP_PRIORITY),
  rules: array(RuleSchema),
});
export type Group = InferOutput<typeof GroupSchema>;

export type SubscriptionRule = Rule;

const SubscriptionSchema = object({
  ...subscriptionFields,
  priority: optional(PrioritySchema, DEFAULT_SUBSCRIPTION_PRIORITY),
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
