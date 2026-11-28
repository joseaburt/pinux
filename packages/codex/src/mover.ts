import { readdir } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import {
  isSafeSessionId,
  transferSession,
  type MoveResult,
  type SessionMover,
} from "@pinux/agents";
import { CODEX } from "./provider.js";

const ROLLOUT = /^rollout-.+-([0-9a-f-]{36})\.jsonl$/i;

/** `<CODEX_HOME>/sessions/YYYY/MM/DD/rollout-<date>-<id>.jsonl`, wherever its date folder is. */
async function locate(sessionId: string, configDir: string): Promise<string | undefined> {
  if (!isSafeSessionId(sessionId)) return undefined;
  const root = join(configDir, "sessions");
  const subdirs = async (dir: string): Promise<string[]> =>
    (await readdir(dir, { withFileTypes: true }).catch(() => []))
      .filter((e) => e.isDirectory())
      .map((e) => e.name);
  for (const year of await subdirs(root)) {
    for (const month of await subdirs(join(root, year))) {
      for (const day of await subdirs(join(root, year, month))) {
        const dir = join(root, year, month, day);
        const name = (await readdir(dir).catch(() => [] as string[])).find(
          (n) => ROLLOUT.exec(n)?.[1] === sessionId,
        );
        if (name) return join(dir, name);
      }
    }
  }
  return undefined;
}

/**
 * The same history with another id: only the `id` and `session_id` fields of the first line (`session_meta`) change, and
 * the rest of the bytes is left as it is.
 */
export function forkCodexContent(lines: readonly string[], oldId: string, newId: string): string {
  const [first = "", ...rest] = lines;
  const head = first.replace(
    new RegExp(`("(?:id|session_id)"\\s*:\\s*")${oldId.replace(/[^\w-]/g, "")}(")`, "g"),
    `$1${newId}$2`,
  );
  if (!head.includes(newId))
    throw new Error("The session id was not found in the first line of the rollout.");
  return `${[head, ...rest].join("\n")}\n`;
}

/** Options of the Codex session mover. */
export interface CodexMoverOptions {
  newId?: () => string;
  now?: () => Date;
}

/** Carries a Codex session (a rollout file) between account folders. Never touches `auth.json`: its refresh tokens are single-use. */
export function createCodexSessionMover(options: CodexMoverOptions = {}): SessionMover {
  return {
    id: CODEX,
    async has(sessionId, configDir) {
      return (await locate(sessionId, configDir)) !== undefined;
    },
    async move({ sessionId, from, to }): Promise<MoveResult> {
      if (!isSafeSessionId(sessionId)) throw new Error(`Not a valid session id: ${sessionId}`);
      const sourcePath = await locate(sessionId, from);
      if (!sourcePath) throw new Error(`The session ${sessionId} is not in ${from}.`);
      const within = relative(join(from, "sessions"), sourcePath);
      if (within.startsWith("..") || within.split(sep).length !== 4) {
        throw new Error(`The rollout is not in sessions/YYYY/MM/DD/: ${sourcePath}`);
      }
      // Same name and same date folder as the original, unless the destination already has it somewhere.
      const targetPath = (await locate(sessionId, to)) ?? join(to, "sessions", within);
      const result = await transferSession({
        sessionId,
        sourcePath,
        targetPath,
        ...(options.newId ? { newId: options.newId } : {}),
        fork: (newId, lines) => {
          const date = options.now?.() ?? new Date();
          const day = [
            String(date.getUTCFullYear()),
            String(date.getUTCMonth() + 1).padStart(2, "0"),
            String(date.getUTCDate()).padStart(2, "0"),
          ];
          const stamp = date.toISOString().slice(0, 19).replace(/:/g, "-");
          return {
            path: join(to, "sessions", ...day, `rollout-${stamp}-${newId}.jsonl`),
            content: forkCodexContent(lines, sessionId, newId),
          };
        },
      });
      return { status: result.status, sessionId: result.sessionId };
    },
  };
}
