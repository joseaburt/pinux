import { homedir } from "node:os";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
  createFailureClassifier,
  findExecutable,
  installReadPaths,
  spawnConfined,
  withBinOnPath,
  type AgentRuntime,
  type RuntimeEvent,
  type TurnInput,
} from "@pinux/agents";
import { randomUUID } from "node:crypto";
import { identityFileFor } from "./files.js";
import { CLAUDE_CODE } from "./provider.js";

/** Options of the Claude Code runtime. */
export interface ClaudeRuntimeOptions {
  /** Path of the `claude` program. Default: found on PATH and in the usual places (or `PINUX_CLAUDE_BIN`). */
  bin?: string;
  home?: string;
}

const MAX_TOOL_OUTPUT = 20_000;
/** Where, inside the account folder, the CLI keeps its temporary files when it runs inside a universe. */
const TMP_FOLDER = "pinux-tmp";
type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/** The command line of one turn. The prompt travels through stdin, never as an argument. */
export function buildClaudeArgs(input: TurnInput): string[] {
  const args = ["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages"];
  if (input.sessionId !== null)
    args.push(input.started ? "--resume" : "--session-id", input.sessionId);
  // Nobody can answer a permission prompt in a headless turn: refuse instead of hanging.
  args.push("--permission-prompts", "none");
  if (input.model) args.push("--model", input.model);
  if (input.effort) args.push("--effort", input.effort);
  if (input.permissionMode) args.push("--permission-mode", input.permissionMode);
  // Inside a universe the operating system is the boundary, and two sandboxes cannot nest: its own must be off, even when
  // the person's settings turn it on, or every command would fail with `sandbox_apply: Operation not permitted`.
  if (input.boundary) args.push("--settings", JSON.stringify({ sandbox: { enabled: false } }));
  // The CLI saves the system prompt with the session and does not change it when resuming.
  if (input.systemPrompt && !input.started) args.push("--append-system-prompt", input.systemPrompt);
  return args;
}

const toolText = (content: unknown): string => {
  if (typeof content === "string") return content;
  if (Array.isArray(content))
    return content.map((b) => (isObject(b) ? (str(b.text) ?? "") : "")).join("");
  return "";
};

/** Turns the stream-json lines of `claude -p` into runtime events. One line in, zero or more events out. Never throws. */
export class ClaudeStreamNormalizer {
  readonly #blocks = new Map<number, "text" | "other">();
  readonly #tools = new Map<string, string>();
  result: { ok: boolean; text: string } | undefined;

  push(line: string): RuntimeEvent[] {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      return []; // a broken line is not worth stopping the turn for
    }
    if (!isObject(parsed) || typeof parsed["type"] !== "string") return [];
    // Subagents write into the same stream with a parent: their inner steps are not the caller's turn.
    if (str(parsed["parent_tool_use_id"]) !== undefined && parsed["type"] !== "result") return [];
    switch (parsed["type"]) {
      case "system":
        return parsed["subtype"] === "init" && str(parsed["session_id"])
          ? [{ type: "session", sessionId: str(parsed["session_id"]) as string }]
          : [];
      case "stream_event":
        return this.#stream(parsed["event"]);
      case "assistant":
        return this.#assistant(parsed["message"]);
      case "user":
        return this.#user(parsed["message"]);
      case "result":
        return this.#result(parsed);
      default:
        return [];
    }
  }

  #stream(event: unknown): RuntimeEvent[] {
    if (!isObject(event)) return [];
    if (event["type"] === "message_start") this.#blocks.clear();
    const index = num(event["index"]);
    if (event["type"] === "content_block_start" && isObject(event["content_block"])) {
      this.#blocks.set(index, event["content_block"]["type"] === "text" ? "text" : "other");
      return [];
    }
    if (event["type"] !== "content_block_delta" || !isObject(event["delta"])) return [];
    const delta = event["delta"];
    const text = str(delta["text"]);
    // Only text blocks: with thinking deltas the API sends the reasoning empty.
    if (delta["type"] !== "text_delta" || this.#blocks.get(index) !== "text" || !text) return [];
    return [{ type: "text.delta", text }];
  }

  #assistant(message: unknown): RuntimeEvent[] {
    const content =
      isObject(message) && Array.isArray(message["content"])
        ? (message["content"] as unknown[])
        : [];
    const events: RuntimeEvent[] = [];
    for (const block of content) {
      if (!isObject(block)) continue;
      if (block["type"] === "text")
        events.push({ type: "text.completed", text: str(block["text"]) ?? "" });
      else if (block["type"] === "tool_use") {
        const id = str(block["id"]) ?? "";
        const name = str(block["name"]) ?? "";
        this.#tools.set(id, name);
        events.push({ type: "tool.started", id, name, input: block["input"] ?? {} });
      }
    }
    return events;
  }

  #user(message: unknown): RuntimeEvent[] {
    const content =
      isObject(message) && Array.isArray(message["content"])
        ? (message["content"] as unknown[])
        : [];
    const events: RuntimeEvent[] = [];
    for (const block of content) {
      if (!isObject(block) || block["type"] !== "tool_result") continue;
      const id = str(block["tool_use_id"]) ?? "";
      events.push({
        type: "tool.completed",
        id,
        name: this.#tools.get(id) ?? null,
        output: toolText(block["content"]).slice(0, MAX_TOOL_OUTPUT),
        isError: block["is_error"] === true,
      });
      this.#tools.delete(id);
    }
    return events;
  }

  #result(line: Json): RuntimeEvent[] {
    const events: RuntimeEvent[] = [];
    // `modelUsage` is the running total of the WHOLE session; the caller subtracts what it already knew.
    const perModel: Record<
      string,
      { input: number; output: number; cacheRead: number; cacheWrite: number }
    > = {};
    if (isObject(line["modelUsage"])) {
      for (const [model, usage] of Object.entries(line["modelUsage"])) {
        if (!isObject(usage)) continue;
        perModel[model] = {
          input: num(usage["inputTokens"]),
          output: num(usage["outputTokens"]),
          cacheRead: num(usage["cacheReadInputTokens"]),
          cacheWrite: num(usage["cacheCreationInputTokens"]),
        };
      }
    }
    if (Object.keys(perModel).length > 0)
      events.push({ type: "usage", perModel, cumulative: true });
    const text = str(line["result"]) ?? "";
    const ok = line["is_error"] !== true && line["subtype"] === "success";
    this.result = { ok, text };
    if (!ok) {
      const errors = Array.isArray(line["errors"])
        ? line["errors"].filter((e): e is string => typeof e === "string")
        : [];
      const reason =
        text ||
        errors.join("; ") ||
        str(line["terminal_reason"]) ||
        str(line["subtype"]) ||
        "unknown error";
      events.push({ type: "failure", message: reason });
    }
    return events;
  }
}

const classify = createFailureClassifier({
  isAuth: (text) =>
    /not logged in|please run \/login|invalid api key|authentication[_ ]error|oauth token (?:has )?expired|\b401\b/i.test(
      text,
    ),
  isTransient: (text) =>
    /\boverloaded\b|\b529\b|api error: (?:5\d\d|connection|request timed out)|api retries? (?:exhausted|failed)|retry limit/i.test(
      text,
    ),
});

/** The Claude Code runtime: runs one turn with `claude -p --output-format stream-json`, without a shell. */
export function createClaudeRuntime(options: ClaudeRuntimeOptions = {}): AgentRuntime {
  const home = options.home ?? homedir();
  return {
    id: CLAUDE_CODE,
    newSessionId: () => randomUUID(),
    classify,
    async boundary({ configDir, env }) {
      const bin = await findExecutable("claude", {
        override: options.bin ?? env["PINUX_CLAUDE_BIN"],
        env,
        home,
      });
      const mac = process.platform === "darwin";
      return {
        // The API, and the sign-in and its renewal.
        domains: ["api.anthropic.com", "claude.ai", "platform.claude.com"],
        needs: {
          read: [
            ...(bin ? await installReadPaths(bin) : []),
            // macOS keeps the sign-in in the login keychain and reads the system preferences to find it.
            ...(mac
              ? [join(home, "Library", "Keychains"), join(home, "Library", "Preferences")]
              : []),
          ],
          write: [
            configDir,
            identityFileFor(configDir, home),
            join(configDir, TMP_FOLDER),
            join(home, mac ? "Library/Caches" : ".cache", "claude-cli-nodejs"),
          ],
        },
        readOnly: false,
      };
    },
    async *runTurn(input): AsyncGenerator<RuntimeEvent> {
      const bin = await findExecutable("claude", {
        override: options.bin ?? input.env["PINUX_CLAUDE_BIN"],
        env: input.env,
        home,
      });
      if (!bin) {
        yield {
          type: "failure",
          message:
            "Claude Code CLI (`claude`) was not found. Install it, or set PINUX_CLAUDE_BIN to its path.",
        };
        yield { type: "done", ok: false, exitCode: null, signal: null, stderr: "" };
        return;
      }
      const normalizer = new ClaudeStreamNormalizer();
      // Its private temporary folder lives in the account folder, which the boundary lets it write.
      const tmp = input.boundary
        ? join(input.env["CLAUDE_CONFIG_DIR"] ?? join(home, ".claude"), TMP_FOLDER)
        : undefined;
      if (tmp) {
        const made = await mkdir(tmp, { recursive: true }).then(
          () => undefined,
          (error: unknown) => (error instanceof Error ? error.message : String(error)),
        );
        if (made !== undefined) {
          yield {
            type: "failure",
            message: `Could not prepare the temporary folder of claude: ${made}`,
          };
          yield { type: "done", ok: false, exitCode: null, signal: null, stderr: "" };
          return;
        }
      }
      const { lines, exit, violations } = await spawnConfined(
        {
          command: bin,
          args: buildClaudeArgs(input),
          cwd: input.cwd,
          env: withBinOnPath(tmp ? { ...input.env, CLAUDE_CODE_TMPDIR: tmp } : input.env, bin),
          input: input.prompt,
          signal: input.signal,
        },
        input.boundary,
      );
      for await (const line of lines) yield* normalizer.push(line);
      const end = await exit;
      for (const violation of await violations()) yield { type: "violation", violation };
      if (end.spawnError)
        yield { type: "failure", message: `Could not run claude: ${end.spawnError}` };
      yield {
        type: "done",
        ok: normalizer.result?.ok === true,
        ...(normalizer.result ? { text: normalizer.result.text } : {}),
        exitCode: end.code,
        signal: end.signal,
        stderr: end.stderr,
      };
    },
  };
}
