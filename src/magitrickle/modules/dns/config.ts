import {
  array,
  boolean,
  integer,
  nonEmpty,
  number,
  object,
  parse,
  picklist,
  pipe,
  strictObject,
  string,
  type InferOutput,
} from "valibot";

import { dnsExclusionsSchema } from "../../../shared/modules/dns/interception";

export const interceptionSettingsSchema = strictObject({
  interceptAll: boolean(),
  interceptExclude: dnsExclusionsSchema,
});
const endpoint = object({ address: string(), port: pipe(number(), integer()) });
const snapshotSchema = object({
  settings: interceptionSettingsSchema,
  revision: pipe(string(), nonEmpty()),
  context: object({
    mode: picklist(["auto", "proxy", "nfqueue"]),
    disableRemap53: boolean(),
    link: array(string()),
    host: endpoint,
    upstream: endpoint,
  }),
  runtime: object({ mode: picklist(["proxy", "nfqueue", "stopped"]) }),
});
export type DnsProxySnapshot = InferOutput<typeof snapshotSchema>;
export type DnsProxySettings = InferOutput<typeof interceptionSettingsSchema>;

export function readDnsProxySnapshot(value: unknown): DnsProxySnapshot {
  try {
    return parse(snapshotSchema, value);
  } catch {
    throw new Error("Invalid DNS interception settings response.");
  }
}
