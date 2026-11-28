import { appendFile, readFile, readdir, stat } from "node:fs/promises";
import type { SessionMover } from "@pinux/agents";
import { describe, expect, it } from "vitest";

export interface SessionMoverFixture {
  mover: SessionMover;
  /** Two account config folders, empty. */
  from: string;
  to: string;
  /** Writes a session to an account folder: a header line that carries the id, then these lines. Returns its path. */
  write(configDir: string, sessionId: string, lines: string[]): Promise<string>;
  /** All the complete lines of a session in an account folder, or undefined when it is not there. */
  read(configDir: string, sessionId: string): Promise<string[] | undefined>;
  /** Every file under an account folder (relative paths), to check nothing else was written. */
  files(configDir: string): Promise<string[]>;
  /** Predictable ids for the fork. */
  newId: string;
}

const ID = "11111111-2222-4333-8444-555555555555";

/** The tests every `SessionMover` Plug must pass: copy, advance, nothing to do, fork without ever overwriting history. */
export function sessionMoverContract(
  name: string,
  setup: () => Promise<SessionMoverFixture>,
): void {
  describe(`SessionMover contract: ${name}`, () => {
    it("copies a session that is not in the destination, verified and private", async () => {
      const f = await setup();
      await f.write(f.from, ID, ["a", "b", "c"]);
      expect(await f.mover.has(ID, f.to)).toBe(false);
      const result = await f.mover.move({ sessionId: ID, from: f.from, to: f.to });
      expect(result).toEqual({ status: "copied", sessionId: ID });
      expect(await f.read(f.to, ID)).toEqual(await f.read(f.from, ID));
      expect(await f.mover.has(ID, f.to)).toBe(true);
      const copy = (await f.files(f.to)).find((p) => p.endsWith(".jsonl"));
      expect((await stat(`${f.to}/${copy ?? ""}`)).mode & 0o777).toBe(0o600);
    });

    it("never copies a line that a live agent has not finished writing", async () => {
      const f = await setup();
      const path = await f.write(f.from, ID, ["a", "b"]);
      await appendFile(path, '{"half":"written');
      const complete = (await readFile(path, "utf8")).split("\n").slice(0, -1).filter(Boolean);
      await f.mover.move({ sessionId: ID, from: f.from, to: f.to });
      expect(await f.read(f.to, ID)).toEqual(complete);
    });

    it("advances a destination that is behind the source", async () => {
      const f = await setup();
      await f.write(f.to, ID, ["a"]);
      await f.write(f.from, ID, ["a", "b", "c"]);
      const result = await f.mover.move({ sessionId: ID, from: f.from, to: f.to });
      expect(result.status).toBe("advanced");
      expect(await f.read(f.to, ID)).toEqual(await f.read(f.from, ID));
    });

    it("does nothing when the copies are identical, and keeps a destination that is ahead", async () => {
      const f = await setup();
      await f.write(f.from, ID, ["a", "b"]);
      await f.write(f.to, ID, ["a", "b"]);
      expect((await f.mover.move({ sessionId: ID, from: f.from, to: f.to })).status).toBe(
        "already-there",
      );
      await f.write(f.to, ID, ["a", "b", "c", "d"]);
      const before = await f.read(f.to, ID);
      expect((await f.mover.move({ sessionId: ID, from: f.from, to: f.to })).status).toBe(
        "destination-ahead",
      );
      expect(await f.read(f.to, ID)).toEqual(before);
    });

    it("forks with a new id when both copies advanced, and NEVER overwrites either history", async () => {
      const f = await setup();
      await f.write(f.from, ID, ["a", "b", "from-only"]);
      await f.write(f.to, ID, ["a", "b", "to-only"]);
      const sourceBefore = await f.read(f.from, ID);
      const targetBefore = await f.read(f.to, ID);
      const result = await f.mover.move({ sessionId: ID, from: f.from, to: f.to });
      expect(result.status).toBe("forked");
      expect(result.sessionId).toBe(f.newId);
      expect(await f.read(f.from, ID)).toEqual(sourceBefore);
      expect(await f.read(f.to, ID)).toEqual(targetBefore);
      const forked = await f.read(f.to, f.newId);
      expect(forked?.some((l) => l.includes("from-only"))).toBe(true);
      expect(forked?.some((l) => l.includes("to-only"))).toBe(false);
      expect(forked?.join("\n")).toContain(f.newId);
      expect(forked?.[0]).not.toContain(ID);
    });

    it("leaves no temporary file behind", async () => {
      const f = await setup();
      await f.write(f.from, ID, ["a"]);
      await f.mover.move({ sessionId: ID, from: f.from, to: f.to });
      expect((await f.files(f.to)).filter((p) => p.includes(".tmp-"))).toEqual([]);
      expect(await readdir(f.to)).toBeDefined();
    });

    it("fails clearly when the session is not in the source, and for an id that is not safe", async () => {
      const f = await setup();
      await expect(f.mover.move({ sessionId: ID, from: f.from, to: f.to })).rejects.toThrow(
        /not in/,
      );
      await expect(
        f.mover.move({ sessionId: "../../etc/passwd", from: f.from, to: f.to }),
      ).rejects.toThrow(/valid session id/);
      expect(await f.mover.has("../../etc/passwd", f.from)).toBe(false);
      expect(await f.files(f.to)).toEqual([]);
    });
  });
}
