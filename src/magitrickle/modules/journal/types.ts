import {
  array,
  boolean,
  number,
  object,
  optional,
  picklist,
  string,
  type InferOutput,
} from "valibot";

const AnswerSchema = object({
  name: string(),
  type: string(),
  value: string(),
  ttl: number(),
});

const MatchSchema = object({
  kind: picklist(["group", "subscription"]),
  id: string(),
  name: string(),
  ruleId: string(),
  ruleType: string(),
  rule: string(),
  /** Name from the answer that matched the rule (the query itself or a CNAME). */
  domain: string(),
});
export type JournalMatch = InferOutput<typeof MatchSchema>;

export const JournalEntrySchema = object({
  id: number(),
  retained_from: number(),
  time: number(),
  client: string(),
  network: string(),
  name: string(),
  type: string(),
  rcode: string(),
  answers: array(AnswerSchema),
  droppedAAAA: optional(boolean()),
  /** Matched rule sets in the order they are applied: the last one wins. */
  matches: array(MatchSchema),
});

export type JournalEntry = Omit<InferOutput<typeof JournalEntrySchema>, "retained_from">;
