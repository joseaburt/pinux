import { describe, expect, it } from "vitest";
import { isUniverseError, parseUniverseFile } from "../src/index.js";

const FILE = "/p/.pinux/universe.json";
const message = (text: string): string => {
  try {
    parseUniverseFile(FILE, text);
  } catch (error) {
    if (isUniverseError(error, "UNIVERSE_CONFIG_INVALID")) return error.message;
    throw error;
  }
  return "no error";
};

describe("parseUniverseFile", () => {
  it("reads a valid file", () => {
    expect(
      parseUniverseFile(
        FILE,
        JSON.stringify({
          version: 1,
          level: "read-write",
          zones: [{ path: "docs", level: "read" }],
          allowedDomains: ["registry.npmjs.org"],
        }),
      ),
    ).toEqual({
      level: "read-write",
      zones: [{ path: "docs", level: "read" }],
      allowedDomains: ["registry.npmjs.org"],
    });
  });

  it("accepts a file that only lists domains", () => {
    expect(parseUniverseFile(FILE, '{"version":1,"allowedDomains":["a.example"]}')).toEqual({
      zones: [],
      allowedDomains: ["a.example"],
    });
  });

  it("names the file and the field in every error", () => {
    expect(message("{")).toMatch(/universe\.json: \(file\): it is not valid JSON/);
    expect(message('{"version":2}')).toContain("universe.json: version:");
    expect(message('{"version":1,"zones":[{"path":"x","level":"admin"}]}')).toContain(
      "zones.0.level:",
    );
    expect(message('{"version":1,"allowedDomain":[]}')).toMatch(/\(file\)|allowedDomain/);
  });

  it("rejects unknown fields so a typo cannot drop a rule", () => {
    expect(message('{"version":1,"zone":[]}')).not.toBe("no error");
    expect(message('{"version":1,"zones":[{"path":"a","level":"read","extra":1}]}')).not.toBe(
      "no error",
    );
  });

  it("requires a base level when zones are defined", () => {
    expect(message('{"version":1,"zones":[{"path":"docs","level":"read"}]}')).toContain(
      "level: it is required",
    );
  });
});
