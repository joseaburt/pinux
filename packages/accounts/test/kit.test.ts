import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BILLING_ENV_VARS,
  canonicalPath,
  isAccountsError,
  isDirectory,
  normalizePath,
  pathExists,
  slugify,
  stripBillingEnv,
} from "../src/index.js";

describe("stripBillingEnv", () => {
  it("removes the five billing variables, reports names, and does not touch the input", () => {
    const base: Record<string, string> = Object.fromEntries([
      ...BILLING_ENV_VARS.map((n) => [n, "x"] as const),
      ["PATH", "/bin"] as const,
    ]);
    const { env, removed } = stripBillingEnv(base);
    expect(env).toEqual({ PATH: "/bin" });
    expect(removed).toHaveLength(5);
    expect(base["OPENAI_API_KEY"]).toBe("x");
  });

  it("removes nothing when none is set", () => {
    expect(stripBillingEnv({ A: "1" })).toEqual({ env: { A: "1" }, removed: [] });
  });
});

describe("paths", () => {
  it("expands ~ and resolves relative paths", () => {
    expect(normalizePath("~")).toBe(homedir());
    expect(normalizePath("~/x")).toBe(join(homedir(), "x"));
    expect(normalizePath("rel")).toBe(resolve("rel"));
    expect(normalizePath("~/x", "/h")).toBe("/h/x");
  });

  it("checks files and folders without throwing", async () => {
    expect(await pathExists(import.meta.dirname)).toBe(true);
    expect(await pathExists(join(import.meta.dirname, "nope"))).toBe(false);
    expect(await isDirectory(import.meta.dirname)).toBe(true);
    expect(await isDirectory(import.meta.filename)).toBe(false);
    expect(await canonicalPath("/definitely/not/here")).toBe("/definitely/not/here");
  });
});

describe("slugify", () => {
  it.each([
    ["Work Account!", "work-account"],
    ["Trabajo ñandú", "trabajo-nandu"],
    ["  --a--  ", "a"],
    ["!!!", ""],
    ["x".repeat(60), "x".repeat(40)],
    [`${"a".repeat(39)} b`, "a".repeat(39)],
  ])("%s -> %s", (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });
});

describe("isAccountsError", () => {
  it("rejects other errors", () => {
    expect(isAccountsError(new Error("x"))).toBe(false);
  });
});
