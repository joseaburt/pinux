import { chmod, mkdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import lockfile from "proper-lockfile";
import writeFileAtomic from "write-file-atomic";
import { HarnessError } from "../errors.js";
import { parseStateKey, type StateDefinition, type StateStore } from "../state.js";

const DIR_MODE = 0o700;
const FILE_MODE = 0o600;

/** Options of the file state store. */
export interface FileStateStoreOptions {
  /** The harness home. State lives in `<home>/state`. */
  home: string;
  /** How long to wait for another process holding the same file lock. Default 10 000 ms. */
  lockTimeoutMs?: number;
}

/**
 * StateStore Plug backed by JSON files.
 * - Writes are atomic (temp file + rename), folders are 0700 and files 0600.
 * - Writers in one process are queued; writers in different processes use a lock file.
 * - Every file is `{ "version": n, "data": … }`. A file that does not match is reported, never touched.
 */
export function createFileStateStore(options: FileStateStoreOptions): StateStore {
  const root = join(options.home, "state");
  const timeout = options.lockTimeoutMs ?? 10_000;
  const queues = new Map<string, Promise<unknown>>();

  const fileFor = (key: string): string => `${join(root, ...parseStateKey(key))}.json`;

  async function ensureDir(file: string): Promise<void> {
    const dir = dirname(file);
    await mkdir(dir, { recursive: true, mode: DIR_MODE });
    // mkdir applies the umask and leaves existing folders alone: enforce 0700 on every folder we own.
    for (const folder of new Set([options.home, root, dir])) await chmod(folder, DIR_MODE);
  }

  async function load<T>(file: string, definition: StateDefinition<T>): Promise<T | undefined> {
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    }
    return decode(file, text, definition);
  }

  async function store<T>(file: string, definition: StateDefinition<T>, value: T): Promise<void> {
    const parsed = definition.schema.safeParse(value);
    if (!parsed.success) {
      throw new HarnessError(
        "INVALID_STATE",
        `Refusing to write ${file}: the value does not match its schema (${parsed.error.message}).`,
      );
    }
    await writeFileAtomic(
      file,
      `${JSON.stringify({ version: definition.version, data: parsed.data }, null, 2)}\n`,
      {
        mode: FILE_MODE,
      },
    );
  }

  /** Serializes work on one file inside this process, then across processes with a lock file. */
  async function exclusive<R>(file: string, work: () => Promise<R>): Promise<R> {
    const previous = queues.get(file) ?? Promise.resolve();
    const run = previous.then(async () => {
      await ensureDir(file);
      let release: () => Promise<void>;
      try {
        release = await lockfile.lock(file, {
          realpath: false,
          stale: Math.max(timeout, 5_000),
          retries: { retries: Math.ceil(timeout / 50), minTimeout: 10, maxTimeout: 50 },
        });
      } catch (error) {
        throw new HarnessError(
          "STATE_LOCKED",
          `Could not lock ${file} within ${String(timeout)} ms: another process is writing it. Retry in a moment.`,
          { cause: error },
        );
      }
      try {
        return await work();
      } finally {
        await release();
      }
    });
    queues.set(
      file,
      run.catch(() => undefined),
    );
    return run;
  }

  return {
    read: (key, definition) => load(fileFor(key), definition),
    write: (key, definition, value) => {
      const file = fileFor(key);
      return exclusive(file, () => store(file, definition, value));
    },
    update: (key, definition, transform) => {
      const file = fileFor(key);
      return exclusive(file, async () => {
        const next = await transform(await load(file, definition));
        await store(file, definition, next);
        return next;
      });
    },
  };
}

function decode<T>(file: string, text: string, definition: StateDefinition<T>): T {
  const broken = (why: string): never => {
    throw new HarnessError(
      "INVALID_STATE",
      `State file ${file} is invalid: ${why}. It was left untouched; fix or remove it.`,
      {
        details: { file },
      },
    );
  };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return broken("it is not valid JSON");
  }
  if (typeof json !== "object" || json === null || !("version" in json) || !("data" in json)) {
    return broken('it has no "version" and "data" fields');
  }
  if (json.version !== definition.version) {
    return broken(
      `it has version ${String(json.version)} but this release reads version ${String(definition.version)}`,
    );
  }
  const parsed = definition.schema.safeParse(json.data);
  if (!parsed.success)
    return broken(`its data does not match the schema (${parsed.error.message})`);
  return parsed.data;
}
