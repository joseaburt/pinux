import { spawn } from "node:child_process";
import { access, readdir, realpath } from "node:fs/promises";
import { constants } from "node:fs";
import { homedir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import type { UniverseViolation } from "@pinux/universe";
import type { TurnBoundary } from "./ports.js";

/** What `spawnLines` runs. */
export interface SpawnLinesOptions {
  command: string;
  args: readonly string[];
  cwd: string;
  env: Record<string, string | undefined>;
  /** Written to stdin, then stdin is closed. */
  input?: string;
  /** Aborting kills the whole process tree: SIGTERM, then SIGKILL after `killAfterMs`. */
  signal?: AbortSignal | undefined;
  killAfterMs?: number;
}

/** A running process: its output line by line and how it ended. */
export interface SpawnedLines {
  lines: AsyncIterable<string>;
  /** Resolves when the process ended and its output was fully read. */
  exit: Promise<{
    code: number | null;
    signal: string | null;
    stderr: string;
    spawnError?: string;
  }>;
}

const STDERR_TAIL = 2000;

/**
 * Runs a program WITHOUT a shell (arguments are a list, never a string) and yields its stdout line by line.
 * The process gets its own group so an abort reaches what the agent started (a running `Bash`, a dev server).
 * Written here instead of using execa because the tree kill needs a process group, which execa does not set up.
 */
export function spawnLines(options: SpawnLinesOptions): SpawnedLines {
  const queue: string[] = [];
  let wake: (() => void) | undefined;
  let finished = false;
  let stderr = "";
  const env = Object.fromEntries(
    Object.entries(options.env).filter(([, v]) => v !== undefined),
  ) as Record<string, string>;

  const child = spawn(options.command, [...options.args], {
    cwd: options.cwd,
    env,
    stdio: ["pipe", "pipe", "pipe"],
    detached: process.platform !== "win32",
  });

  const signalGroup = (name: NodeJS.Signals): void => {
    try {
      if (child.pid === undefined) return;
      if (process.platform === "win32") child.kill(name);
      else process.kill(-child.pid, name);
    } catch {
      // ESRCH: it already ended.
    }
  };
  let killTimer: NodeJS.Timeout | undefined;
  const abort = (): void => {
    signalGroup("SIGTERM");
    killTimer = setTimeout(() => {
      signalGroup("SIGKILL");
    }, options.killAfterMs ?? 3000);
    killTimer.unref();
  };
  if (options.signal?.aborted) abort();
  else options.signal?.addEventListener("abort", abort, { once: true });

  let pending = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    pending += chunk;
    const parts = pending.split("\n");
    pending = parts.pop() ?? "";
    queue.push(...parts);
    wake?.();
  });
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk: string) => {
    stderr = (stderr + chunk).slice(-STDERR_TAIL);
  });
  child.stdin.on("error", () => undefined); // the process may end before reading its input
  child.stdin.end(options.input ?? "");

  const exit = new Promise<Awaited<SpawnedLines["exit"]>>((resolve) => {
    const end = (code: number | null, signal: string | null, spawnError?: string): void => {
      if (pending !== "") queue.push(pending);
      pending = "";
      finished = true;
      if (killTimer) clearTimeout(killTimer);
      options.signal?.removeEventListener("abort", abort);
      wake?.();
      resolve({ code, signal, stderr: stderr.trim(), ...(spawnError ? { spawnError } : {}) });
    };
    child.on("error", (error) => {
      end(null, null, error.message);
    });
    child.on("close", (code, signal) => {
      end(code, signal);
    });
  });

  const lines: AsyncIterable<string> = {
    [Symbol.asyncIterator]() {
      return {
        async next(): Promise<IteratorResult<string>> {
          for (;;) {
            const line = queue.shift();
            if (line !== undefined) return { value: line, done: false };
            if (finished) return { value: undefined, done: true };
            await new Promise<void>((resolve) => {
              wake = resolve;
            });
          }
        },
      };
    },
  };
  return { lines, exit };
}

/** A process started inside a boundary (or not): the lines it printed, how it ended and what the boundary stopped. */
export interface SpawnedConfined extends SpawnedLines {
  /** Call after `exit`: frees the boundary and returns what it stopped. Empty without a boundary. */
  violations: () => Promise<readonly UniverseViolation[]>;
}

/**
 * Like `spawnLines`, but through the boundary when there is one: the process cannot read, write or call more than the universe
 * allows, and neither can anything it starts. If the boundary cannot be set up this throws and nothing runs.
 */
export async function spawnConfined(
  options: SpawnLinesOptions,
  boundary: TurnBoundary | undefined,
): Promise<SpawnedConfined> {
  if (!boundary) {
    return { ...spawnLines(options), violations: () => Promise.resolve([]) };
  }
  const confined = await boundary.confinement.wrap(
    { command: options.command, args: options.args, cwd: options.cwd, env: options.env },
    boundary.universe,
    { needs: boundary.needs },
  );
  const run = spawnLines({
    ...options,
    command: confined.spec.command,
    args: confined.spec.args,
    cwd: confined.spec.cwd,
    env: { ...confined.spec.env },
  });
  let finished: Promise<readonly UniverseViolation[]> | undefined;
  return {
    ...run,
    violations: () => (finished ??= run.exit.then(() => confined.finish())),
  };
}

const isExecutable = (path: string): Promise<boolean> =>
  access(path, constants.X_OK).then(
    () => true,
    () => false,
  );

/**
 * Where a CLI is installed. An app started from a launcher does not inherit the terminal's PATH (nvm, ~/.local/bin),
 * so the usual places are searched too. Order: the explicit `override`, then PATH, then those places.
 */
export async function findExecutable(
  name: string,
  options: {
    override?: string | undefined;
    env?: Record<string, string | undefined>;
    home?: string;
  } = {},
): Promise<string | undefined> {
  if (options.override !== undefined && options.override !== "") {
    return (await isExecutable(options.override)) ? options.override : undefined;
  }
  const home = options.home ?? homedir();
  const nvmRoot = join(home, ".nvm", "versions", "node");
  const nvm = await readdir(nvmRoot).then(
    (versions) => versions.map((v) => join(nvmRoot, v, "bin")),
    () => [] as string[],
  );
  const dirs = [
    ...(options.env?.["PATH"] ?? process.env["PATH"] ?? "").split(delimiter),
    join(home, ".local", "bin"),
    "/opt/homebrew/bin",
    "/usr/local/bin",
    join(home, ".npm-global", "bin"),
    join(home, ".volta", "bin"),
    join(home, ".bun", "bin"),
    ...nvm,
  ].filter((d) => d !== "");
  for (const dir of dirs) {
    const path = join(dir, name);
    if (await isExecutable(path)) return path;
  }
  return undefined;
}

/** A script that starts with `#!/usr/bin/env node` needs `node` on the PATH: the CLI's own folder has it. */
export function withBinOnPath(
  env: Record<string, string | undefined>,
  bin: string,
): Record<string, string | undefined> {
  return {
    ...env,
    PATH: [dirname(bin), env["PATH"]].filter((p) => p !== undefined && p !== "").join(delimiter),
  };
}

/**
 * What a CLI program needs to be read to start: its install tree (the Node prefix when it is an npm package, so `node` is inside)
 * and the folder of the link that points to it. A boundary that hides the home folder must open these again.
 */
export async function installReadPaths(bin: string): Promise<string[]> {
  const real = await realpath(bin).catch(() => bin);
  const marker = "/lib/node_modules/";
  const tree = real.includes(marker) ? real.slice(0, real.indexOf(marker)) : dirname(real);
  return [...new Set([tree, dirname(bin), dirname(real)])];
}
