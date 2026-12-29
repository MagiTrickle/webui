import { array, fallback, type InferOutput, object, optional, parse, string } from "valibot";

import { groupFields, RuleSchema, subscriptionFields } from "../shared/schemas";
import { RULE_TYPES as SHARED_RULE_TYPES } from "../shared/types";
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

export const RULE_TYPES = [...SHARED_RULE_TYPES, { value: "dscp", label: "DSCP" }];

export { type Interfaces } from "../shared/types";
