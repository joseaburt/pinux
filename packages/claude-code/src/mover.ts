import { cp, readdir, stat } from "node:fs/promises";
import { constants } from "node:fs";
import { dirname, join } from "node:path";
import {
  isSafeSessionId,
  transferSession,
  type MoveResult,
  type SessionMover,
} from "@pinux/agents";
import { CLAUDE_CODE } from "./provider.js";

/** Where a session lives in an account folder: `<configDir>/projects/<cwd-slug>/<id>.jsonl` (the slug is the CLI's own). */
async function locate(
  sessionId: string,
  configDir: string,
): Promise<{ path: string; project: string } | undefined> {
  if (!isSafeSessionId(sessionId)) return undefined;
  const root = join(configDir, "projects");
  for (const entry of await readdir(root, { withFileTypes: true }).catch(() => [])) {
    if (!entry.isDirectory()) continue;
    const path = join(root, entry.name, `${sessionId}.jsonl`);
    if (
      await stat(path).then(
        (s) => s.isFile(),
        () => false,
      )
    )
      return { path, project: entry.name };
  }
  return undefined;
}

/**
 * The same history with another `sessionId`: the exact text `"sessionId":"<old>"` is replaced and the rest of the bytes is
 * left as it is (nothing is reserialized). Lines that carry ANOTHER id (inherited from an earlier session) are kept.
 */
export function forkClaudeContent(lines: readonly string[], oldId: string, newId: string): string {
  const needle = `"sessionId":"${oldId}"`;
  const replacement = `"sessionId":"${newId}"`;
  return `${lines.map((line) => line.split(needle).join(replacement)).join("\n")}\n`;
}

/** Options of the Claude Code session mover. */
export interface ClaudeMoverOptions {
  newId?: () => string;
}

/**
 * Carries a Claude Code session between account folders. Only transcripts move (`projects/…/<id>.jsonl` and its helper
 * folder `<id>/`): never `.claude.json`, the keychain or any credential.
 */
export function createClaudeSessionMover(options: ClaudeMoverOptions = {}): SessionMover {
  return {
    id: CLAUDE_CODE,
    async has(sessionId, configDir) {
      return (await locate(sessionId, configDir)) !== undefined;
    },
    async move({ sessionId, from, to }): Promise<MoveResult> {
      if (!isSafeSessionId(sessionId)) throw new Error(`Not a valid session id: ${sessionId}`);
      const source = await locate(sessionId, from);
      if (!source) throw new Error(`The session ${sessionId} is not in ${from}.`);
      const projectDir = join(to, "projects", source.project);
      const result = await transferSession({
        sessionId,
        sourcePath: source.path,
        targetPath: join(projectDir, `${sessionId}.jsonl`),
        ...(options.newId ? { newId: options.newId } : {}),
        fork: (newId, lines) => ({
          path: join(projectDir, `${newId}.jsonl`),
          content: forkClaudeContent(lines, sessionId, newId),
        }),
      });
      // The helper folder (big tool outputs): what is missing is added, an existing file is never overwritten.
      const helper = join(dirname(source.path), sessionId);
      if (
        result.status !== "forked" &&
        (await stat(helper).then(
          (s) => s.isDirectory(),
          () => false,
        ))
      ) {
        await cp(helper, join(projectDir, sessionId), {
          recursive: true,
          force: false,
          errorOnExist: false,
          mode: constants.COPYFILE_EXCL,
        });
      }
      return { status: result.status, sessionId: result.sessionId };
    },
  };
}
