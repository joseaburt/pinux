import { describe, expect, it } from "vitest";
import type { Universe } from "@pinux/universe";
import {
  createViolationPrinter,
  isBroadDomain,
  MAX_READ_LINES,
  shorten,
  universeLines,
  violationLine,
} from "../src/universe-notice.js";

const base: Universe = {
  root: "/home/ana/proj",
  level: "read-write",
  zones: [],
  allowedDomains: [{ pattern: "api.anthropic.com", origin: "provider" }],
  protectedPaths: [],
};

describe("universeLines", () => {
  it("says where the agent works and that the network is the provider's only", () => {
    expect(universeLines(base, "/home/ana")).toEqual({
      info: ["universe: ~/proj (read-write) · 0 zones · network: provider only"],
      warnings: [],
    });
  });

  it("counts zones and names the domains that are not the provider's", () => {
    const { info } = universeLines(
      {
        ...base,
        zones: [{ path: "/home/ana/proj/docs", level: "read", origin: "option" }],
        allowedDomains: [
          ...base.allowedDomains,
          { pattern: "registry.npmjs.org", origin: "option" },
        ],
      },
      "/home/ana",
    );
    expect(info).toEqual([
      "universe: ~/proj (read-write) · 1 zone · network: provider + registry.npmjs.org",
    ]);
  });

  it("tells that the project file added domains, and where", () => {
    const { warnings } = universeLines(
      {
        ...base,
        projectFile: "/home/ana/proj/.pinux/universe.json",
        allowedDomains: [
          ...base.allowedDomains,
          { pattern: "registry.npmjs.org", origin: "project-file" },
        ],
      },
      "/home/ana",
    );
    expect(warnings).toEqual(["network: ~/proj/.pinux/universe.json allows registry.npmjs.org"]);
  });

  it("warns about domains where anyone can host content, wherever they come from", () => {
    const { warnings } = universeLines(
      {
        ...base,
        allowedDomains: [
          ...base.allowedDomains,
          { pattern: "github.com", origin: "option" },
          { pattern: "*.amazonaws.com", origin: "option" },
          { pattern: "registry.npmjs.org", origin: "option" },
        ],
      },
      "/home/ana",
    );
    expect(warnings).toEqual([
      "warning: github.com lets data leave to any account on it",
      "warning: *.amazonaws.com lets data leave to any account on it",
    ]);
  });

  it("does not warn about the provider's own domains", () => {
    expect(
      universeLines(
        { ...base, allowedDomains: [{ pattern: "claude.ai", origin: "provider" }] },
        "/h",
      ).warnings,
    ).toEqual([]);
  });

  it("is loud when there is no boundary, and gives the reason", () => {
    const out = universeLines({ ...base, unrestricted: { reason: "a disposable container" } });
    expect(out.info).toEqual([]);
    expect(out.warnings).toEqual([
      "warning: NO BOUNDARY — the agent can reach everything you can (a disposable container)",
    ]);
  });
});

describe("isBroadDomain", () => {
  it.each([
    ["github.com", true],
    ["gist.github.com", true],
    ["*.github.com", true],
    ["raw.githubusercontent.com", true],
    ["my-app.vercel.app", true],
    ["*.example.com", false],
    ["registry.npmjs.org", false],
    ["api.anthropic.com", false],
  ])("%s → %s", (pattern, broad) => {
    expect(isBroadDomain(pattern)).toBe(broad);
  });
});

describe("violationLine", () => {
  const v = {
    kind: "file",
    access: "read",
    target: "/home/ana/.ssh/id_rsa",
    rule: "x",
    via: "os",
  } as const;
  it("names what was stopped, with the home folder shortened", () => {
    expect(violationLine(v, "/home/ana")).toBe("blocked: read ~/.ssh/id_rsa");
    expect(violationLine({ ...v, access: "write" }, "/home/ana")).toBe(
      "blocked: write ~/.ssh/id_rsa",
    );
  });

  it("says which option would allow a blocked host", () => {
    expect(
      violationLine({ kind: "network", target: "example.com:443", rule: "x", via: "proxy" }),
    ).toBe("blocked: network example.com:443 — allow it with --allow-domain example.com");
  });

  it("says what was removed because the system could not stop it being created", () => {
    expect(
      violationLine(
        { ...v, target: "/home/ana/proj/.mcp.json", access: "write", via: "post-turn-check" },
        "/home/ana",
      ),
    ).toBe("removed: ~/proj/.mcp.json (created inside a protected path)");
  });
});

describe("shorten", () => {
  it("only shortens what is inside the home folder", () => {
    expect(shorten("/home/ana", "/home/ana")).toBe("~");
    expect(shorten("/home/anabel/x", "/home/ana")).toBe("/home/anabel/x");
    expect(shorten("/tmp/x", "/home/ana")).toBe("/tmp/x");
  });
});

describe("createViolationPrinter", () => {
  const read = (target: string) =>
    ({ kind: "file", access: "read", target, rule: "x", via: "os" }) as const;
  const run = (
    events: Parameters<ReturnType<typeof createViolationPrinter>["add"]>[0][],
  ): string[] => {
    const lines: string[] = [];
    const printer = createViolationPrinter((l) => lines.push(l), {
      pathDirs: ["/opt/node/bin"],
      home: "/home/ana",
    });
    for (const e of events) printer.add(e);
    printer.finish();
    return lines;
  };

  it("always prints a network stop and a write, once per target", () => {
    expect(
      run([
        { kind: "network", target: "example.com:443", rule: "x", via: "proxy" },
        { kind: "network", target: "example.com:443", rule: "x", via: "proxy" },
        { kind: "file", access: "write", target: "/home/ana/x", rule: "x", via: "os" },
      ]),
    ).toEqual([
      "blocked: network example.com:443 — allow it with --allow-domain example.com",
      "blocked: write ~/x",
    ]);
  });

  it("leaves out what the CLI reads of its own surroundings", () => {
    expect(
      run([
        read("/opt/node/bin/npm"),
        read("/opt/node/bin"),
        read("/home/ana/.gitconfig"),
        read("/home/ana/.config/git/ignore"),
      ]),
    ).toEqual([]);
  });

  it("leaves out the temporary files of the shell and of the CLI itself", () => {
    expect(
      run([
        { kind: "file", access: "write", target: "/private/tmp/zshval0J6", rule: "x", via: "os" },
        {
          kind: "file",
          access: "write",
          target: "/private/tmp/claude-501/a/b",
          rule: "x",
          via: "os",
        },
        read("/home/ana/.zprofile"),
      ]),
    ).toEqual([]);
  });

  it("caps the other reads and counts the rest", () => {
    const events = Array.from({ length: MAX_READ_LINES + 3 }, (_, i) =>
      read(`/home/ana/file${String(i)}`),
    );
    const lines = run(events);
    expect(lines).toHaveLength(MAX_READ_LINES + 1);
    expect(lines.at(-1)).toBe("blocked: 3 more reads outside the universe");
  });

  it("does not let reads hide a network stop that comes after them", () => {
    const events = [
      ...Array.from({ length: MAX_READ_LINES + 2 }, (_, i) => read(`/home/ana/f${String(i)}`)),
      { kind: "network", target: "late.test:443", rule: "x", via: "proxy" } as const,
    ];
    expect(run(events)).toContain(
      "blocked: network late.test:443 — allow it with --allow-domain late.test",
    );
  });
});
