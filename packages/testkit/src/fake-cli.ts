import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export type FakeStep =
  | { emit: unknown }
  | { emitRaw: string }
  | { wait: number }
  | { stderr: string }
  | { exit: number }
  | { waitForSignal: true }
  /** Try to read and write these paths and save what happened as JSON in `report`. */
  | { probe: { report: string; read?: string[]; write?: string[] } }
  | { die: "SIGKILL" | "SIGTERM" };

export interface FakeTurn {
  steps: FakeStep[];
}

export interface FakeInvocation {
  kind: "claude" | "codex";
  args: string[];
  session: string | undefined;
  prompt: string;
  cwd: string;
  env: {
    CLAUDE_CONFIG_DIR: string | null;
    CODEX_HOME: string | null;
    hasAnthropicKey: boolean;
    hasOpenaiKey: boolean;
    /** Whether `PINUX_TEST_TOKEN`, a variable whose name looks like a secret, reached the process. */
    hasSecretLike: boolean;
    /** The proxy and the certificate file the process was started with, to check what a boundary hands over. */
    httpsProxy: string | null;
    codexCaCertificate: string | null;
  };
}

export const FAKE_CLAUDE_BIN = fileURLToPath(new URL("../fakes/fake-claude.mjs", import.meta.url));
export const FAKE_CODEX_BIN = fileURLToPath(new URL("../fakes/fake-codex.mjs", import.meta.url));

/** A fake CLI in a temporary folder: the program, the script it plays and the log of how it was called. */
export class FakeCli {
  readonly bin: string;
  readonly dir: string;
  readonly #kind: string;
  readonly #script: string;
  readonly #log: string;

  private constructor(kind: string, bin: string, dir: string) {
    this.#kind = kind;
    this.bin = bin;
    this.dir = dir;
    this.#script = join(dir, "script.json");
    this.#log = join(dir, "log.jsonl");
  }

  static async create(kind: "claude" | "codex"): Promise<FakeCli> {
    return new FakeCli(
      kind,
      kind === "claude" ? FAKE_CLAUDE_BIN : FAKE_CODEX_BIN,
      await mkdtemp(join(tmpdir(), "pinux-fake-")),
    );
  }

  /** The next invocations play these turns, in order. */
  async script(turns: FakeTurn[]): Promise<void> {
    await writeFile(this.#script, JSON.stringify({ turns }));
  }

  /** Environment variables the fake needs (merge them into the child's environment). */
  get env(): Record<string, string> {
    const prefix = `FAKE_${this.#kind.toUpperCase()}`;
    return { [`${prefix}_SCRIPT`]: this.#script, [`${prefix}_LOG`]: this.#log };
  }

  async invocations(): Promise<FakeInvocation[]> {
    try {
      return (await readFile(this.#log, "utf8"))
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l) as FakeInvocation);
    } catch {
      return [];
    }
  }
}
