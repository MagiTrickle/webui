import {
  array,
  boolean,
  fallback,
  number,
  object,
  optional,
  string,
  type InferOutput,
} from "valibot";

import {
  groupFields,
  subscriptionFields,
  RuleSchema as SubscriptionRuleSchema,
} from "../shared/schemas";
import {
  DEFAULT_GROUP_PRIORITY,
  DEFAULT_SUBSCRIPTION_PRIORITY,
  PrioritySchema,
} from "../shared/utils/priority";

export { SubscriptionRuleSchema };
export const RuleSchema = object({
  ...SubscriptionRuleSchema.entries,
  name: fallback(string(), ""),
});
export type Rule = InferOutput<typeof RuleSchema>;

export const GroupSchema = object({
  ...groupFields,
  profile: optional(string()),
  priority: optional(PrioritySchema, DEFAULT_GROUP_PRIORITY),
  rules: array(RuleSchema),
});
export type Group = InferOutput<typeof GroupSchema>;
export type SubscriptionRule = InferOutput<typeof SubscriptionRuleSchema>;

export const SubscriptionSchema = object({
  ...subscriptionFields,
  profile: optional(string()),
  priority: optional(PrioritySchema, DEFAULT_SUBSCRIPTION_PRIORITY),
  rules: array(SubscriptionRuleSchema),
  fetchInterface: optional(string()),
  overrides: optional(
    array(object({ rule: string(), type: optional(string()), enable: optional(boolean()) })),
  ),
});
export type Subscription = InferOutput<typeof SubscriptionSchema>;

export const ProfileSchema = object({
  id: string(),
  name: string(),
  interfaces: array(string()),
  on_unavailable: optional(string(), "blackhole"),
  usage: optional(object({ groups: number(), subscriptions: number() })),
});
export type Profile = InferOutput<typeof ProfileSchema>;

export { RULE_TYPES, type Interfaces } from "../shared/types";
