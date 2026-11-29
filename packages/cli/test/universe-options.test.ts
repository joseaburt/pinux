import { describe, expect, it } from "vitest";
import { universeOf } from "../src/chat.js";
import { CliError } from "../src/errors.js";

const fails = (options: Parameters<typeof universeOf>[0]): string => {
  try {
    universeOf(options);
  } catch (error) {
    if (error instanceof CliError) return error.message;
    throw error;
  }
  return "no error";
};

describe("the universe asked for on the command line", () => {
  it("is nothing when no option is given: the default is the working folder", () => {
    expect(universeOf({})).toBeUndefined();
  });

  it("reads a folder, zones and domains, and marks them as options", () => {
    expect(
      universeOf({
        universe: "..",
        zone: ["../shared:read", "docs:none", "C:\\odd:read-write"],
        allowDomain: ["registry.npmjs.org", "*.github.com"],
      }),
    ).toEqual({
      origin: "option",
      root: "..",
      zones: [
        { path: "../shared", level: "read" },
        { path: "docs", level: "none" },
        { path: "C:\\odd", level: "read-write" },
      ],
      allowDomains: ["registry.npmjs.org", "*.github.com"],
    });
  });

  it("explains a zone it cannot read", () => {
    for (const bad of ["docs", "docs:admin", ":read", "docs:"]) {
      expect(fails({ zone: [bad] })).toContain("Bad --zone");
    }
  });

  it("runs with no boundary only with a reason, and the reason is kept", () => {
    expect(
      universeOf({ dangerouslySkipUniverse: true, reason: "  a disposable container  " }),
    ).toEqual({
      unrestricted: { reason: "a disposable container" },
    });
    expect(fails({ dangerouslySkipUniverse: true })).toContain("--reason");
    expect(fails({ dangerouslySkipUniverse: true, reason: "   " })).toContain("--reason");
  });

  it("with no boundary ignores the other options: there is nothing left to open", () => {
    expect(
      universeOf({
        dangerouslySkipUniverse: true,
        reason: "x",
        zone: ["a:read"],
        allowDomain: ["x.test"],
      }),
    ).toEqual({ unrestricted: { reason: "x" } });
  });
});
