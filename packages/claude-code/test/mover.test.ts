import {
  appendFile,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sessionMoverContract } from "@pinux/testkit";
import { afterAll, describe, expect, it } from "vitest";
import { createClaudeSessionMover, forkClaudeContent } from "../src/index.js";

const roots: string[] = [];
afterAll(async () => {
  await Promise.all(roots.map((r) => rm(r, { recursive: true, force: true })));
});
const PROJECT = "-work-app";
const NEW_ID = "99999999-8888-4777-8666-555555555555";
const temp = async (): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), "pinux-claude-move-"));
  roots.push(dir);
  return dir;
};
const write = async (configDir: string, id: string, lines: string[]): Promise<string> => {
  const dir = join(configDir, "projects", PROJECT);
  await mkdir(dir, { recursive: true });
  const path = join(dir, `${id}.jsonl`);
  const header = JSON.stringify({
    type: "user",
    sessionId: id,
    cwd: "/work/app",
    message: { content: "hi" },
  });
  await writeFile(
    path,
    `${[header, ...lines.map((l) => JSON.stringify({ type: "assistant", sessionId: id, text: l }))].join("\n")}\n`,
  );
  return path;
};
const read = async (configDir: string, id: string): Promise<string[] | undefined> =>
  readFile(join(configDir, "projects", PROJECT, `${id}.jsonl`), "utf8").then(
    (t) => t.split("\n").filter(Boolean),
    () => undefined,
  );
const files = async (dir: string): Promise<string[]> =>
  (await readdir(dir, { recursive: true, withFileTypes: true }))
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(dir.length + 1));

sessionMoverContract("claude-code", async () => ({
  mover: createClaudeSessionMover({ newId: () => NEW_ID }),
  from: await temp(),
  to: await temp(),
  write,
  read,
  files,
  newId: NEW_ID,
}));

describe("claude session mover", () => {
  it("puts the session in the same project folder, whatever the destination had", async () => {
    const [from, to] = [await temp(), await temp()];
    await write(from, "11111111-2222-4333-8444-555555555555", ["a"]);
    await createClaudeSessionMover().move({
      sessionId: "11111111-2222-4333-8444-555555555555",
      from,
      to,
    });
    expect((await readdir(join(to, "projects"))).sort()).toEqual([PROJECT]);
  });

  it("copies the helper folder, adding what is missing and never overwriting a file", async () => {
    const [from, to] = [await temp(), await temp()];
    const id = "11111111-2222-4333-8444-555555555555";
    const source = await write(from, id, ["a"]);
    const aux = join(source, "..", id, "tool-results");
    await mkdir(aux, { recursive: true });
    await writeFile(join(aux, "big.txt"), "from source");
    await writeFile(join(aux, "new.txt"), "new");
    const existing = join(to, "projects", PROJECT, id, "tool-results");
    await mkdir(existing, { recursive: true });
    await writeFile(join(existing, "big.txt"), "KEEP ME");
    await createClaudeSessionMover().move({ sessionId: id, from, to });
    expect(await readFile(join(existing, "big.txt"), "utf8")).toBe("KEEP ME");
    expect(await readFile(join(existing, "new.txt"), "utf8")).toBe("new");
  });

  it("does not touch credentials or account files", async () => {
    const [from, to] = [await temp(), await temp()];
    const id = "11111111-2222-4333-8444-555555555555";
    await write(from, id, ["a"]);
    await writeFile(join(from, ".claude.json"), '{"secret":"x"}');
    await createClaudeSessionMover().move({ sessionId: id, from, to });
    expect((await files(to)).every((p) => p.startsWith("projects/"))).toBe(true);
  });

  it("forks by replacing only the exact sessionId field, leaving other ids alone", () => {
    const lines = [
      '{"type":"user","sessionId":"OLD","text":"mentions OLD in text"}',
      '{"type":"assistant","sessionId":"OTHER"}',
    ];
    expect(forkClaudeContent(lines, "OLD", "NEW")).toBe(
      '{"type":"user","sessionId":"NEW","text":"mentions OLD in text"}\n{"type":"assistant","sessionId":"OTHER"}\n',
    );
  });

  it("uses a random id for the fork when none is injected, and is happy with a folder that does not exist yet", async () => {
    const [from, to] = [await temp(), await temp()];
    const id = "11111111-2222-4333-8444-555555555555";
    await write(from, id, ["a", "x"]);
    await write(to, id, ["a", "y"]);
    const result = await createClaudeSessionMover().move({ sessionId: id, from, to });
    expect(result.status).toBe("forked");
    expect(result.sessionId).toMatch(/^[0-9a-f-]{36}$/);
    expect((await stat(join(to, "projects", PROJECT, `${result.sessionId}.jsonl`))).isFile()).toBe(
      true,
    );
    await appendFile(join(to, "projects", PROJECT, `${result.sessionId}.jsonl`), "");
  });
});
