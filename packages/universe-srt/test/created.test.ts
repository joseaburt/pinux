import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Universe } from "@pinux/universe";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createdSince, snapshotMissing } from "../src/index.js";

let base: string;
beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "pinux-created-"));
});
afterEach(async () => {
  await rm(base, { recursive: true, force: true });
});

const universe = (): Universe => ({
  root: base,
  level: "read-write",
  zones: [],
  allowedDomains: [],
  protectedPaths: [
    { path: join(base, ".mcp.json"), deny: "write", reason: "mcp" },
    { path: join(base, ".claude"), deny: "write", reason: "claude" },
    { path: join(base, ".git", "hooks"), deny: "write", reason: "hooks" },
    { path: join(base, ".secrets"), deny: "read-write", reason: "secrets" },
  ],
});

it("remembers what is missing, and reports only what appears afterwards", async () => {
  await mkdir(join(base, ".git", "hooks"), { recursive: true });
  const missing = await snapshotMissing(universe());
  expect(missing).toEqual([join(base, ".mcp.json"), join(base, ".claude")]);
  expect(await createdSince(missing)).toEqual([]);

  await writeFile(join(base, ".mcp.json"), "{}");
  await mkdir(join(base, ".claude"));
  await writeFile(join(base, ".secrets"), "x");
  expect((await createdSince(missing)).map((v) => v.target)).toEqual([
    join(base, ".mcp.json"),
    join(base, ".claude"),
  ]);
  expect((await createdSince(missing))[0]).toMatchObject({
    kind: "file",
    access: "write",
    via: "post-turn-check",
  });
});

it("sees a dangling link as created", async () => {
  const missing = [join(base, "link")];
  const { symlink } = await import("node:fs/promises");
  await symlink(join(base, "nowhere"), join(base, "link"));
  expect(await createdSince(missing)).toHaveLength(1);
});
