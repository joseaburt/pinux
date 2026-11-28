import { describe, expect, it } from "vitest";
import type { Universe } from "@pinux/universe";
import { commandLine, filesystemPolicy, hiddenAreas, shellQuote } from "../src/index.js";

const mac = { home: "/Users/ana", platform: "darwin" } as const;
const linux = { home: "/home/ana", platform: "linux" } as const;

const universe: Universe = {
  root: "/Users/ana/proj",
  level: "read-write",
  zones: [
    { path: "/Users/ana/proj/docs", level: "read", origin: "project-file" },
    { path: "/Users/ana/proj/vendor", level: "none", origin: "project-file" },
    { path: "/Users/ana/shared", level: "read-write", origin: "option" },
  ],
  allowedDomains: [],
  protectedPaths: [
    { path: "/Users/ana/.ssh", deny: "read-write", reason: "secrets" },
    { path: "/Users/ana/proj/.git/hooks", deny: "write", reason: "hooks" },
  ],
};

describe("filesystemPolicy", () => {
  const policy = filesystemPolicy(
    universe,
    { read: ["/opt/node"], write: ["/Users/ana/.claude"] },
    mac,
  );

  it("writes only the root, the read-write zones and what the CLI needs", () => {
    expect(policy.allowWrite).toEqual([
      "/Users/ana/proj",
      "/Users/ana/shared",
      "/Users/ana/.claude",
    ]);
  });

  it("keeps read-only parts closed for writing: protected paths and read or none zones", () => {
    expect(policy.denyWrite).toEqual([
      "/Users/ana/.ssh",
      "/Users/ana/proj/.git/hooks",
      "/Users/ana/proj/docs",
      "/Users/ana/proj/vendor",
    ]);
  });

  it("closes the hidden areas and what the universe hides, and opens the universe again", () => {
    expect(policy.denyRead).toEqual([
      ...hiddenAreas(mac),
      "/Users/ana/proj/vendor",
      "/Users/ana/.ssh",
    ]);
    expect(policy.allowRead).toEqual([
      "/Users/ana/proj",
      "/Users/ana/proj/docs",
      "/Users/ana/shared",
      "/opt/node",
      "/Users/ana/.claude",
    ]);
  });

  it("a read-only universe writes nothing but what the CLI needs", () => {
    const p = filesystemPolicy(
      { ...universe, level: "read", zones: [] },
      { read: [], write: [] },
      mac,
    );
    expect(p.allowWrite).toEqual([]);
    expect(p.allowRead).toEqual(["/Users/ana/proj"]);
  });

  it("a hidden universe reads nothing but its zones", () => {
    const p = filesystemPolicy(
      {
        ...universe,
        level: "none",
        zones: [{ path: "/Users/ana/proj/docs", level: "read", origin: "option" }],
      },
      { read: [], write: [] },
      mac,
    );
    expect(p.allowRead).toEqual(["/Users/ana/proj/docs"]);
  });
});

describe("hiddenAreas", () => {
  it("closes homes, volumes and temporary folders, and keeps the system readable", () => {
    expect(hiddenAreas(mac)).toEqual([
      "/Users/ana",
      "/Users",
      "/Volumes",
      "/private/tmp",
      "/private/var/tmp",
      "/private/var/folders",
    ]);
    const areas = hiddenAreas(linux);
    expect(areas).toEqual(
      expect.arrayContaining(["/home/ana", "/home", "/tmp", "/var/tmp", "/mnt"]),
    );
    for (const system of ["/usr", "/bin", "/etc", "/lib", "/System", "/dev"]) {
      expect(areas).not.toContain(system);
    }
  });

  it("does not repeat the home folder when it is one of the areas", () => {
    expect(
      hiddenAreas({ home: "/root", platform: "linux" }).filter((a) => a === "/root"),
    ).toHaveLength(1);
  });
});

describe("shell quoting", () => {
  it("wraps each word so that nothing in it is syntax", () => {
    expect(shellQuote("plain")).toBe("'plain'");
    expect(shellQuote("it's")).toBe("'it'\\''s'");
    expect(shellQuote('$(rm -rf /); `x` "y" \n *')).toBe("'$(rm -rf /); `x` \"y\" \n *'");
  });

  it("joins a command and its arguments", () => {
    expect(commandLine("/bin/echo", ["a b", "c"])).toBe("'/bin/echo' 'a b' 'c'");
  });

  it("refuses a NUL character, which no command line can carry", () => {
    expect(() => shellQuote("a\0b")).toThrow("NUL");
  });
});
