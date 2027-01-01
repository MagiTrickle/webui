import { API_BASE, createMagitrickleMockApp } from "../../dev/magitrickle-app.ts";
import { DEFAULT_GROUP_PRIORITY } from "../shared/utils/priority";
import type { Group } from "./types";

const DEMO_GROUPS: Group[] = [
  {
    id: "11223344",
    name: "Example group",
    color: "#5b337f",
    interface: "wg0",
    enable: true,
    priority: DEFAULT_GROUP_PRIORITY,
    rules: [
      { id: "aabbccdd", rule: "example.org", type: "namespace", enable: true },
      { id: "eeff0011", rule: "*.cdn.example.net", type: "wildcard", enable: true },
      { id: "22334455", rule: "api.example.com", type: "domain", enable: true },
    ],
  },
];

const app = createMagitrickleMockApp({
  authEnabled: false,
  initialGroups: DEMO_GROUPS,
  canInstallUpdate: false,
  logging: false,
});

const nativeFetch = globalThis.fetch.bind(globalThis);

globalThis.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const url = new URL(rawUrl, globalThis.location.href);
  if (
    url.origin === globalThis.location.origin &&
    (url.pathname === API_BASE || url.pathname.startsWith(`${API_BASE}/`))
  ) {
    const request = new Request(input, init);
    if (request.signal.aborted) {
      return Promise.reject(new DOMException("The operation was aborted.", "AbortError"));
    }
    return Promise.resolve(app.fetch(request));
  }
  return nativeFetch(input, init);
};
