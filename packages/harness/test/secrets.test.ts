import { describe, expect, it } from "vitest";
import { maskDeep, maskSecrets } from "../src/secrets.js";

describe("maskSecrets", () => {
  it.each([
    ["an Anthropic key", "key sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123 end"],
    ["a GitHub token", `token ghp_${"a".repeat(36)} end`],
    ["a bearer header", "Authorization: Bearer abcdefghijklmnopqrstuvwxyz"],
    ["a named variable", "ANTHROPIC_API_KEY=supersecretvalue123"],
    ["a JWT", "eyJhbGciOiJIUzI1.eyJzdWIiOiIxMjM0.SflKxwRJSMeKKF2QT4"],
  ])("masks %s", (_label, text) => {
    const out = maskSecrets(text);
    expect(out).toContain("[REDACTED]");
    expect(out).not.toMatch(/supersecretvalue|abcdefghijklmnopqrstuvwxyz|ghp_a{36}|SflKxwRJ/);
  });

  it("masks a private key block", () => {
    const text = "-----BEGIN RSA PRIVATE KEY-----\nMIIB\n-----END RSA PRIVATE KEY-----";
    expect(maskSecrets(text)).toBe("[PRIVATE KEY]");
  });

  it("leaves code references and normal text alone", () => {
    for (const text of [
      "use process.env.API_KEY here",
      "TOKEN=$TOKEN",
      "API_KEY=<your-key>",
      "hello world",
      "KEY=[REDACTED]",
    ]) {
      expect(maskSecrets(text)).toBe(text);
    }
  });
});

describe("maskDeep", () => {
  it("masks strings inside objects and arrays and keeps other values", () => {
    const date = new Date(0);
    const out = maskDeep({
      a: ["PASSWORD=hunter2hunter2", 3],
      d: date,
      n: null,
      nested: { t: "ok" },
    });
    expect(out).toEqual({ a: ["PASSWORD=[REDACTED]", 3], d: date, n: null, nested: { t: "ok" } });
    expect(out.d).toBe(date);
  });

  it("handles objects without a prototype", () => {
    const bare = Object.assign(Object.create(null) as Record<string, unknown>, {
      k: "TOKEN=abcdefghij",
    });
    expect(maskDeep(bare)).toEqual({ k: "TOKEN=[REDACTED]" });
  });
});
