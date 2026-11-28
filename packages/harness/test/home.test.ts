import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveHome } from "../src/node/home.js";

describe("resolveHome", () => {
  it("prefers the option over PINUX_HOME and the default", () => {
    expect(resolveHome({ home: "/opt/a", env: { PINUX_HOME: "/opt/b" } })).toBe("/opt/a");
  });

  it("uses PINUX_HOME when no option is given", () => {
    expect(resolveHome({ env: { PINUX_HOME: "/opt/b" } })).toBe("/opt/b");
  });

  it("falls back to ~/.pinux, also when PINUX_HOME is empty", () => {
    expect(resolveHome({ env: {} })).toBe(join(homedir(), ".pinux"));
    expect(resolveHome({ env: { PINUX_HOME: "  " } })).toBe(join(homedir(), ".pinux"));
  });

  it("expands ~ and makes relative paths absolute", () => {
    expect(resolveHome({ home: "~" })).toBe(homedir());
    expect(resolveHome({ home: "~/data" })).toBe(join(homedir(), "data"));
    expect(resolveHome({ home: "rel/dir" })).toBe(resolve("rel/dir"));
  });

  it("reads process.env by default", () => {
    const saved = process.env["PINUX_HOME"];
    process.env["PINUX_HOME"] = "/opt/from-env";
    try {
      expect(resolveHome()).toBe("/opt/from-env");
    } finally {
      if (saved === undefined) delete process.env["PINUX_HOME"];
      else process.env["PINUX_HOME"] = saved;
    }
  });
});
