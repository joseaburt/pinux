import { createHash, randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { mkdir, open, readFile, rename, rm, stat } from "node:fs/promises";
import { basename, join } from "node:path";
import type { MoveResult } from "./ports.js";

/** The kit that session movers share: copy a session transcript between account folders without ever leaving it half written or overwriting history. */

/** SHA-256 of a string or bytes, as hex. */
export const sha256 = (data: string | Uint8Array): string =>
  createHash("sha256").update(data).digest("hex");

/** A session id is used as a file name: safe characters only, never a path. */
export const isSafeSessionId = (id: string): boolean => /^[A-Za-z0-9_-]{1,100}$/.test(id);

/**
 * The COMPLETE lines (ending in `\n`) of a file. What follows the last `\n` is a write in progress by a live agent
 * and does not count. `end` = bytes up to that last `\n`.
 */
export function completeLines(buffer: Buffer): { lines: string[]; end: number } {
  const end = buffer.lastIndexOf(0x0a) + 1;
  if (end === 0) return { lines: [], end: 0 };
  const lines = buffer.subarray(0, end).toString("utf8").split("\n");
  lines.pop();
  return { lines: lines.filter((line) => line.length > 0), end };
}

/** How two copies of a session relate. */
export type Relation = "identical" | "a-ahead" | "b-ahead" | "diverged" | "unrelated";

/** The common prefix decides whether one copy is ahead of the other, they are the same, or they diverged. */
export function compareLines(a: readonly string[], b: readonly string[]): Relation {
  const max = Math.min(a.length, b.length);
  let common = 0;
  while (common < max && a[common] === b[common]) common += 1;
  if (common === a.length && common === b.length) return "identical";
  if (common === a.length) return "b-ahead";
  if (common === b.length) return "a-ahead";
  return common === 0 ? "unrelated" : "diverged";
}

/**
 * Writes `data` to `targetPath` without ever leaving a half session: a temporary file (not ending in `.jsonl`, so no agent
 * sees it as a session), mode 0600, size and hash checked by READING what was written, and only then an atomic `rename`.
 * If the target existed and changed meanwhile, it aborts without overwriting it.
 */
export async function publishFile(
  dir: string,
  targetPath: string,
  data: Buffer,
  previous: { size: number; mtimeMs: number } | undefined,
): Promise<void> {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const temp = join(
    dir,
    `.${basename(targetPath)}.tmp-${String(process.pid)}-${randomBytes(4).toString("hex")}`,
  );
  const handle = await open(temp, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL, 0o600);
  try {
    await handle.writeFile(data);
    await handle.sync();
  } finally {
    await handle.close();
  }
  try {
    const written = await readFile(temp);
    if (written.length !== data.length || sha256(written) !== sha256(data)) {
      throw new Error(
        `The copy does not match the source (${String(written.length)} of ${String(data.length)} bytes): not published.`,
      );
    }
    const now = await stat(targetPath).catch(() => undefined);
    if (previous ? !now || now.size !== previous.size || now.mtimeMs !== previous.mtimeMs : now) {
      throw new Error(`The destination changed while copying (${targetPath}): not overwritten.`);
    }
    await rename(temp, targetPath);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}

/** What `transferSession` needs. */
export interface TransferInput {
  sessionId: string;
  /** Where the session is in the source account. */
  sourcePath: string;
  /** Where the same session would be in the destination account. */
  targetPath: string;
  /** Where a forked copy goes, and the same history with the new id. Called only when both copies advanced. */
  fork(newId: string, lines: readonly string[]): { path: string; content: string };
  newId?: () => string;
}

/**
 * The rules of moving a session between accounts, the same for every provider:
 * not in the destination → copy; destination is a prefix of the source → advance; source is a prefix of the destination
 * (or identical) → nothing to do; both advanced → FORK with a new id. History is never overwritten.
 */
export async function transferSession(
  input: TransferInput,
): Promise<MoveResult & { path: string }> {
  const buffer = await readFile(input.sourcePath);
  const source = completeLines(buffer);
  const data = buffer.subarray(0, source.end);

  let existing: { size: number; mtimeMs: number } | undefined;
  let existingLines: string[] | undefined;
  try {
    existing = await stat(input.targetPath);
    existingLines = completeLines(await readFile(input.targetPath)).lines;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  if (existingLines) {
    const relation = compareLines(source.lines, existingLines);
    if (relation === "identical")
      return { status: "already-there", sessionId: input.sessionId, path: input.targetPath };
    if (relation === "b-ahead")
      return { status: "destination-ahead", sessionId: input.sessionId, path: input.targetPath };
    if (relation !== "a-ahead") {
      const newId = (input.newId ?? (() => crypto.randomUUID()))();
      const forked = input.fork(newId, source.lines);
      await publishFile(
        join(forked.path, ".."),
        forked.path,
        Buffer.from(forked.content, "utf8"),
        undefined,
      );
      return { status: "forked", sessionId: newId, path: forked.path };
    }
  }
  await publishFile(join(input.targetPath, ".."), input.targetPath, data, existing);
  return {
    status: existingLines ? "advanced" : "copied",
    sessionId: input.sessionId,
    path: input.targetPath,
  };
}
