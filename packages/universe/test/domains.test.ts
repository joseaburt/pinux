import { describe, expect, it } from "vitest";
import { matchesDomain, parseDomain } from "../src/index.js";

describe("parseDomain", () => {
  it.each([
    ["example.com", "example.com"],
    ["  Registry.NPMJS.org. ", "registry.npmjs.org"],
    ["*.github.com", "*.github.com"],
    ["localhost", "localhost"],
  ])("accepts %j as %j", (input, expected) => {
    expect(parseDomain(input)).toEqual({ ok: true, pattern: expected });
  });

  it.each([
    ["", "empty"],
    ["*", "bare *"],
    ["*.com", "base of two labels"],
    ["https://example.com", "host name only"],
    ["example.com:443", "host name only"],
    ["example.com/path", "host name only"],
    ["user@example.com", "host name only"],
    ["a.*.com", "leading"],
    ["exa*mple.com", "leading"],
    ["10.0.0.1", "IP addresses"],
    ["bücher.example", "non-ASCII"],
    ["bad host.com", "non-ASCII"],
    ["-bad.com", "valid host name"],
    ["a..b.com", "valid host name"],
  ])("rejects %j", (input, why) => {
    const result = parseDomain(input);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain(why);
  });
});

describe("matchesDomain", () => {
  it("matches the exact host", () => {
    expect(matchesDomain("example.com", "Example.com.")).toBe(true);
    expect(matchesDomain("example.com", "api.example.com")).toBe(false);
  });
  it("matches subdomains with a wildcard, never the base or a look-alike", () => {
    expect(matchesDomain("*.example.com", "api.example.com")).toBe(true);
    expect(matchesDomain("*.example.com", "a.b.example.com")).toBe(true);
    expect(matchesDomain("*.example.com", "example.com")).toBe(false);
    expect(matchesDomain("*.example.com", "badexample.com")).toBe(false);
    expect(matchesDomain("*.example.com", "example.com.evil.test")).toBe(false);
  });
});
