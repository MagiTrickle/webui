import { describe, it } from "bun:test";
import { deepStrictEqual, strictEqual } from "node:assert";

import { clientHost } from "../../../src/magitrickle/modules/journal/format";
import { SSEParser } from "../../../src/magitrickle/modules/journal/sse";
import {
  domainOf,
  domainSuggestions,
  matchesJournalRule,
  patternFor,
} from "../../../src/shared/modules/journal/suggestions";

describe("SSE parser", () => {
  it("parses events split across chunks", () => {
    const parser = new SSEParser();
    deepStrictEqual(parser.push('event: hello\ndata: {"size":1'), []);
    deepStrictEqual(parser.push("0}\n\nid: ab:1\nevent: entry\n"), [
      { id: undefined, event: "hello", data: '{"size":10}' },
    ]);
    deepStrictEqual(parser.push("data: x\n\n"), [{ id: "ab:1", event: "entry", data: "x" }]);
  });

  it("accepts a JSON-escaped entry larger than the router's 1 MiB storage budget", () => {
    const parser = new SSEParser();
    const value = "\u0001".repeat(180000);
    const wire = `event: entry\ndata: ${JSON.stringify({ answers: [{ type: "TXT", value }] })}\n\n`;
    strictEqual(wire.length > 1024 * 1024, true);
    const messages = [];
    for (let i = 0; i < wire.length; i += 32768)
      messages.push(...parser.push(wire.slice(i, i + 32768)));
    strictEqual(messages.length, 1);
    strictEqual(JSON.parse(messages[0].data).answers[0].value, value);
  });

  it("ignores comments and handles CRLF split between chunks", () => {
    const parser = new SSEParser();
    deepStrictEqual(parser.push(": ping\r\n\r\ndata: a\r"), []);
    deepStrictEqual(parser.push("\ndata: b\r\n\r\n"), [
      { id: undefined, event: "message", data: "a\nb" },
    ]);
  });
});

describe("Journal rule suggestions", () => {
  it("offers the name and its parents down to two labels", () => {
    deepStrictEqual(domainSuggestions(["a.b.example.com", "edge.cdn.net", "example.com"]), [
      "a.b.example.com",
      "b.example.com",
      "example.com",
      "edge.cdn.net",
      "cdn.net",
    ]);
    deepStrictEqual(domainSuggestions(["localhost."]), ["localhost"]);
  });

  it("previews only matching journal rules including aliases with a trailing dot", () => {
    strictEqual(matchesJournalRule("example.org.", "domain", "example.org"), true);
    strictEqual(matchesJournalRule("sub.example.org", "domain", "example.org"), false);
    strictEqual(matchesJournalRule("edge.example.org.", "namespace", "example.org"), true);
    strictEqual(matchesJournalRule("notexample.org", "namespace", "example.org"), false);
    strictEqual(matchesJournalRule("api42.example.org", "wildcard", "api?*.example.*"), true);
    strictEqual(matchesJournalRule("api42Xexample.org", "wildcard", "api?*.example.*"), false);
    strictEqual(matchesJournalRule("api.example.org", "wildcard", "api?.example.org"), false);
    strictEqual(matchesJournalRule("anything.org", "regex", ".*"), false);
  });

  it("converts between domains and patterns", () => {
    strictEqual(patternFor("wildcard", "google.com"), "*google.com");
    strictEqual(patternFor("namespace", "google.com"), "google.com");
    strictEqual(domainOf("wildcard", "*google.com"), "google.com");
    strictEqual(domainOf("domain", "google.com"), "google.com");
  });
});

describe("Journal client address", () => {
  it("strips the port", () => {
    strictEqual(clientHost("192.168.1.10:53124"), "192.168.1.10");
    strictEqual(clientHost("[fe80::1]:53"), "fe80::1");
    strictEqual(clientHost("fe80::1"), "fe80::1");
    strictEqual(clientHost(""), "");
  });
});
