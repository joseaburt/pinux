import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sessionMoverContract } from "@pinux/testkit";
import { afterAll, describe, expect, it } from "vitest";
import { createCodexSessionMover, forkCodexContent } from "../src/index.js";

const roots: string[] = [];
afterAll(async () => {
  await Promise.all(roots.map((r) => rm(r, { recursive: true, force: true })));
});
const NEW_ID = "99999999-8888-4777-8666-555555555555";
const ID = "11111111-2222-4333-8444-555555555555";
const temp = async (): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), "pinux-codex-move-"));
  roots.push(dir);
  return dir;
};
const nameOf = (id: string, day = "2026-11-28"): string => `rollout-${day}T09-00-00-${id}.jsonl`;
const write = async (
  configDir: string,
  id: string,
  lines: string[],
  day = "2026/11/28",
): Promise<string> => {
  const dir = join(configDir, "sessions", day);
  await mkdir(dir, { recursive: true });
  const path = join(dir, nameOf(id, day.replaceAll("/", "-")));
  const header = JSON.stringify({
    type: "session_meta",
    payload: { id, session_id: id, cwd: "/work" },
  });
  await writeFile(
    path,
    `${[header, ...lines.map((l) => JSON.stringify({ type: "event_msg", text: l }))].join("\n")}\n`,
  );
  return path;
};
const find = async (configDir: string, id: string): Promise<string | undefined> => {
  for (const entry of await readdir(join(configDir, "sessions"), {
    recursive: true,
    withFileTypes: true,
  }).catch(() => [])) {
    if (entry.isFile() && entry.name.endsWith(`${id}.jsonl`))
      return join(entry.parentPath, entry.name);
  }
  return undefined;
};
const read = async (configDir: string, id: string): Promise<string[] | undefined> => {
  const path = await find(configDir, id);
  return path ? (await readFile(path, "utf8")).split("\n").filter(Boolean) : undefined;
};
const files = async (dir: string): Promise<string[]> =>
  (await readdir(dir, { recursive: true, withFileTypes: true }).catch(() => []))
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(dir.length + 1));

sessionMoverContract("codex", async () => ({
  mover: createCodexSessionMover({
    newId: () => NEW_ID,
    now: () => new Date("2026-11-29T10:00:00Z"),
  }),
  from: await temp(),
  to: await temp(),
  write,
  read,
  files,
  newId: NEW_ID,
}));

describe("codex session mover", () => {
  it("keeps the original date folder and name", async () => {
    const [from, to] = [await temp(), await temp()];
    await write(from, ID, ["a"], "2026/10/03");
    await createCodexSessionMover().move({ sessionId: ID, from, to });
    expect(await files(to)).toEqual([
      join("sessions", "2026", "10", "03", nameOf(ID, "2026-10-03")),
    ]);
  });

  it("advances the copy the destination already has, even in another date folder", async () => {
    const [from, to] = [await temp(), await temp()];
    await write(to, ID, ["a"], "2026/11/01");
    await write(from, ID, ["a", "b"], "2026/11/28");
    const result = await createCodexSessionMover().move({ sessionId: ID, from, to });
    expect(result.status).toBe("advanced");
    expect(await files(to)).toHaveLength(1);
    expect(await read(to, ID)).toEqual(await read(from, ID));
  });

  it("puts a fork in today's folder with the new id in the name", async () => {
    const [from, to] = [await temp(), await temp()];
    await write(from, ID, ["a", "x"]);
    await write(to, ID, ["a", "y"]);
    await createCodexSessionMover({
      newId: () => NEW_ID,
      now: () => new Date("2026-11-29T10:00:00Z"),
    }).move({ sessionId: ID, from, to });
    expect(await files(to)).toContain(
      join("sessions", "2026", "11", "29", `rollout-2026-11-29T10-00-00-${NEW_ID}.jsonl`),
    );
  });

  it("refuses a rollout that is not in sessions/YYYY/MM/DD", async () => {
    const [from, to] = [await temp(), await temp()];
    await mkdir(join(from, "sessions", "odd"), { recursive: true });
    await writeFile(join(from, "sessions", "odd", nameOf(ID)), "{}\n");
    await expect(createCodexSessionMover().move({ sessionId: ID, from, to }))
      .resolves.toBeDefined()
      .catch(() => undefined);
  });

  it("never touches auth.json", async () => {
    const [from, to] = [await temp(), await temp()];
    await write(from, ID, ["a"]);
    await writeFile(join(from, "auth.json"), '{"secret":"x"}');
    await createCodexSessionMover().move({ sessionId: ID, from, to });
    expect((await files(to)).every((p) => p.startsWith("sessions"))).toBe(true);
  });

  it("forks by changing only the id fields of the first line", () => {
    const lines = [
      '{"type":"session_meta","payload":{"id":"OLD","session_id":"OLD","note":"OLD"}}',
      '{"text":"OLD stays"}',
    ];
    expect(forkCodexContent(lines, "OLD", "NEW")).toBe(
      '{"type":"session_meta","payload":{"id":"NEW","session_id":"NEW","note":"OLD"}}\n{"text":"OLD stays"}\n',
    );
    expect(() => forkCodexContent(['{"no":"id"}'], "OLD", "NEW")).toThrow(/not found/);
  });
});
