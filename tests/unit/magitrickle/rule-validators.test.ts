import { describe, it } from "bun:test";
import { strictEqual } from "node:assert";

import {
  isEmptyRule,
  isValidDomain,
  isValidDscp,
  isValidNamespace,
  isValidRegex,
  isValidRule,
  isValidWildcard,
} from "../../../src/shared/utils/rule-validators";

describe("Rule validator", () => {
  it("should be valid regexp", () => {
    strictEqual(isValidRegex("^[a-zA-Z0-9]+$"), true);
    strictEqual(isValidRegex("^[a-zA-Z0-9+$"), false);
    strictEqual(isValidRegex(".*"), true);
    strictEqual(isValidRegex("a(b|c)d"), true);
    strictEqual(isValidRegex("\\d+"), true);
  });

  it("should be valid domain", () => {
    strictEqual(isValidDomain("domain.com"), true);
    strictEqual(isValidDomain("domain.com.cn"), true);
    strictEqual(isValidDomain("domain.com.cn.cn"), true);
    strictEqual(isValidDomain(".com.cn.cn.cn"), false);
    strictEqual(isValidDomain("com.cn.cn."), false);
    strictEqual(isValidDomain("sub.domain.com"), true);
    strictEqual(isValidDomain("sub-domain.com"), true);
    strictEqual(isValidDomain("sub.domain-test.com"), true);
    strictEqual(isValidDomain("123.domain.com"), true);
    strictEqual(isValidDomain("domain.123.com"), true);
    strictEqual(isValidDomain("domain.com123"), true);
    strictEqual(isValidDomain("domain.com-"), true);
    strictEqual(isValidDomain("-domain.com"), true);
    strictEqual(isValidDomain("domain.-com"), true);
    strictEqual(isValidDomain("domain..com"), false);
    strictEqual(isValidDomain(".domain"), false);
    strictEqual(isValidDomain("domain.123"), true);
    strictEqual(isValidDomain("domain.123.123"), true);
    strictEqual(isValidDomain("a.b.c.d"), true);
    strictEqual(isValidDomain("a.b.c.123"), true);
    strictEqual(isValidDomain("a.b.c.d-"), true);
    strictEqual(isValidDomain("a.b.c.-d"), true);
    strictEqual(isValidDomain("a.b.c..d"), false);
    strictEqual(isValidDomain("a.b.c."), false);
    strictEqual(isValidDomain(".a.b.c"), false);
  });

  it("should be valid wildcard", () => {
    strictEqual(isValidWildcard("*.domain.com"), true);
    strictEqual(isValidWildcard("*.sub.domain.com"), true);
    strictEqual(isValidWildcard("domain.com"), true);
    strictEqual(isValidWildcard("sub.domain.com"), true);
    strictEqual(isValidWildcard("*.domain.com.cn"), true);
    strictEqual(isValidWildcard("*.sub.domain.com.cn"), true);
    strictEqual(isValidWildcard("domain.com.cn"), true);
    strictEqual(isValidWildcard("sub.domain.com.cn"), true);
    strictEqual(isValidWildcard("*.domain.com.cn.cn"), true);
    strictEqual(isValidWildcard("*.sub.domain.com.cn.cn"), true);
    strictEqual(isValidWildcard("domain.com.cn.cn"), true);
    strictEqual(isValidWildcard("sub.domain.com.cn.cn"), true);
    strictEqual(isValidWildcard("*.domain.123"), true);
    strictEqual(isValidWildcard("domain.123"), true);
    strictEqual(isValidWildcard("*.domain.123.123"), true);
    strictEqual(isValidWildcard("domain.123.123"), true);
    strictEqual(isValidWildcard("*.domain.com-"), true);
    strictEqual(isValidWildcard("*.domain.-com"), true);
    strictEqual(isValidWildcard("*.domain..com"), false);
    strictEqual(isValidWildcard("*.domain"), true);
    strictEqual(isValidWildcard("*.domain."), false);
    strictEqual(isValidWildcard(".*.domain"), false);
    strictEqual(isValidWildcard("*."), false);
    strictEqual(isValidWildcard("domain"), true);
    strictEqual(isValidWildcard("*domain.com"), true);
  });

  it("should be valid namespace", () => {
    strictEqual(isValidNamespace("domain.com"), true);
    strictEqual(isValidNamespace("domain.com.cn"), true);
    strictEqual(isValidNamespace("domain.com.cn.cn"), true);
    strictEqual(isValidNamespace(".com.cn.cn.cn"), false);
    strictEqual(isValidNamespace("com.cn.cn."), false);
    strictEqual(isValidNamespace("sub.domain.com"), true);
    strictEqual(isValidNamespace("sub-domain.com"), true);
    strictEqual(isValidNamespace("sub.domain-test.com"), true);
    strictEqual(isValidNamespace("123.domain.com"), true);
    strictEqual(isValidNamespace("domain.123.com"), true);
    strictEqual(isValidNamespace("domain.com123"), true);
    strictEqual(isValidNamespace("domain.com-"), true);
    strictEqual(isValidNamespace("-domain.com"), true);
    strictEqual(isValidNamespace("domain.-com"), true);
    strictEqual(isValidNamespace("domain..com"), false);
    strictEqual(isValidNamespace(".domain"), false);
    strictEqual(isValidNamespace("domain.123"), true);
    strictEqual(isValidNamespace("domain.123.123"), true);
    strictEqual(isValidNamespace("a.b.c.d"), true);
    strictEqual(isValidNamespace("a.b.c.123"), true);
    strictEqual(isValidNamespace("a.b.c.d-"), true);
    strictEqual(isValidNamespace("a.b.c.-d"), true);
    strictEqual(isValidNamespace("a.b.c..d"), false);
    strictEqual(isValidNamespace("a.b.c."), false);
    strictEqual(isValidNamespace(".a.b.c"), false);
    strictEqual(isValidNamespace("."), false);
    strictEqual(isValidNamespace(".."), false);
    strictEqual(isValidNamespace("..."), false);
    strictEqual(isValidNamespace("....domain.com"), false);
    strictEqual(isValidNamespace("domain.com...."), false);
  });

  it("should treat empty and whitespace-only rules as empty and valid", () => {
    strictEqual(isEmptyRule({ rule: "" }), true);
    strictEqual(isEmptyRule({ rule: "   " }), true);
    strictEqual(isEmptyRule({ rule: "example.com" }), false);

    strictEqual(isValidRule({ rule: "", type: "namespace" }), true);
    strictEqual(isValidRule({ rule: "   ", type: "domain" }), true);
    strictEqual(isValidRule({ rule: "", type: "subnet" }), true);
    strictEqual(isValidRule({ rule: "bad..domain", type: "namespace" }), false);
    strictEqual(isValidRule({ rule: "example.com", type: "namespace" }), true);
  });

  it("should validate DSCP values and standard class names", () => {
    for (const valid of ["1", "26", "46", "63", "EF", "ef", "AF31", "cs1", "CS7", "VA", "le"]) {
      strictEqual(isValidDscp(valid), true, valid);
      strictEqual(isValidRule({ rule: valid, type: "dscp" }), true, valid);
    }
    for (const invalid of ["0", "01", "64", "-1", "cs0", "be", "af99", " 46", "abc"]) {
      strictEqual(isValidDscp(invalid), false, invalid);
      strictEqual(isValidRule({ rule: invalid, type: "dscp" }), false, invalid);
    }
    strictEqual(isValidRule({ rule: "", type: "dscp" }), true);
  });
});
