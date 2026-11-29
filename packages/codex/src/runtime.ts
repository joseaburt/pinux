import { homedir } from "node:os";
import { access } from "node:fs/promises";
import { join } from "node:path";
import {
  createFailureClassifier,
  findExecutable,
  installReadPaths,
  spawnConfined,
  withBinOnPath,
  type AgentRuntime,
  type PermissionMode,
  type RuntimeEvent,
  type TurnInput,
} from "@pinux/agents";
import { CODEX } from "./provider.js";

/** Options of the Codex runtime. */
export interface CodexRuntimeOptions {
  /** Path of the `codex` program. Default: found on PATH and in the usual places (or `PINUX_CODEX_BIN`). */
  bin?: string;
  home?: string;
}

const MAX_TOOL_OUTPUT = 20_000;
type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const num = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? v : 0);

/**
 * The permission mode as the most restrictive equivalent Codex sandbox. `codex exec` never asks, so what the sandbox does
 * not allow simply fails. Without a mode the sandbox is read-only. A mode with no safe equivalent is refused, never widened.
 */
export function codexSandbox(
  mode: PermissionMode | undefined,
): "read-only" | "workspace-write" | "danger-full-access" {
  if (mode === undefined || mode === "plan") return "read-only";
  if (mode === "acceptEdits") return "workspace-write";
  return "danger-full-access";
}

/** The command line of one turn. The prompt travels through stdin (`-`), never as an argument. */
export function buildCodexArgs(input: TurnInput): string[] {
  // Inside a universe the operating system is the boundary and two sandboxes cannot nest: Codex's own is off. What its
  // permission mode meant (read-only) is kept by the boundary itself (see `boundary` below).
  const sandbox = input.boundary ? "danger-full-access" : codexSandbox(input.permissionMode);
  const model = [
    ...(input.model ? ["-m", input.model] : []),
    ...(input.effort ? ["-c", `model_reasoning_effort=${JSON.stringify(input.effort)}`] : []),
  ];
  // In `resume` the sandbox goes in as configuration.
  return input.started && input.sessionId !== null
    ? [
        "exec",
        "resume",
        "--json",
        "--skip-git-repo-check",
        ...model,
        "-c",
        `sandbox_mode=${JSON.stringify(sandbox)}`,
        input.sessionId,
        "-",
      ]
    : ["exec", "--json", "--skip-git-repo-check", "-s", sandbox, ...model, "-"];
}

const CA_BUNDLES = [
  "/etc/ssl/cert.pem",
  "/etc/ssl/certs/ca-certificates.crt",
  "/etc/pki/tls/certs/ca-bundle.crt",
];

/**
 * Codex inside the boundary needs two fixes that only it can apply from the inside (measured, ADR 0003): the proxy as
 * `127.0.0.1`, because it resolves `localhost` to IPv6 and the proxy listens on IPv4, and a CA file, because on macOS
 * it checks certificates through a system service the boundary closes.
 */
const INSIDE = [
  "for v in HTTPS_PROXY HTTP_PROXY ALL_PROXY https_proxy http_proxy all_proxy; do",
  '  eval "val=\\${$v-}"',
  '  if [ -n "$val" ]; then export "$v=$(printf %s "$val" | sed \'s/localhost/127.0.0.1/\')"; fi',
  "done",
  'if [ -n "$PINUX_CA_BUNDLE" ]; then export CODEX_CA_CERTIFICATE="$PINUX_CA_BUNDLE"; fi',
  'exec "$@"',
].join("\n");

async function firstReadable(paths: readonly string[]): Promise<string | undefined> {
  for (const path of paths) {
    if (
      await access(path).then(
        () => true,
        () => false,
      )
    )
      return path;
  }
  return undefined;
}

/** A Codex text that is about the SESSION (none, expired, 401). "model not supported for a ChatGPT account" is NOT: it is a configuration error, and taking it for "signed out" would set the account aside for nothing. */
export function isCodexAuthMessage(message: string): boolean {
  return /log ?in|logged in|sign ?in|\bauth(?:entication|orization)?\b|\b401\b|unauthorized|refresh token/i.test(
    message,
  );
}

/** Turns `codex exec --json` lines into runtime events. Only what was measured with codex-cli is interpreted. Never throws. */
export class CodexStreamNormalizer {
  readonly #commands = new Set<string>();
  readonly #model: string;
  result: { ok: boolean } | undefined;

  constructor(model: string | undefined) {
    this.#model = model ?? "codex";
  }

  push(line: string): RuntimeEvent[] {
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      return [];
    }
    if (!isObject(parsed)) return [];
    switch (str(parsed["type"])) {
      case "thread.started":
        return str(parsed["thread_id"])
          ? [{ type: "session", sessionId: str(parsed["thread_id"]) as string }]
          : [];
      case "item.started":
      case "item.completed":
        return this.#item(
          parsed["type"] === "item.completed",
          isObject(parsed["item"]) ? parsed["item"] : {},
        );
      case "turn.completed": {
        this.result = { ok: true };
        const usage = isObject(parsed["usage"]) ? parsed["usage"] : {};
        // Codex reports the tokens of THIS turn, with no model name: the one asked for (or "codex") names them.
        return [
          {
            type: "usage",
            cumulative: false,
            perModel: {
              [this.#model]: {
                input: num(usage["input_tokens"]),
                output: num(usage["output_tokens"]),
                cacheRead: num(usage["cached_input_tokens"]),
                cacheWrite: num(usage["cache_write_input_tokens"]),
              },
            },
          },
        ];
      }
      case "turn.failed": {
        this.result = { ok: false };
        const message = isObject(parsed["error"]) ? str(parsed["error"]["message"]) : undefined;
        return [{ type: "failure", message: message ?? "the turn failed" }];
      }
      case "error":
        return [{ type: "failure", message: str(parsed["message"]) ?? "codex reported an error" }];
      default:
        return [];
    }
  }

  #item(completed: boolean, item: Json): RuntimeEvent[] {
    const id = str(item["id"]) ?? "";
    const kind = str(item["type"]);
    if (kind === "agent_message")
      return completed ? [{ type: "text.completed", text: str(item["text"]) ?? "" }] : [];
    if (kind !== "command_execution") return [];
    if (!completed) {
      this.#commands.add(id);
      return [
        { type: "tool.started", id, name: "Bash", input: { command: str(item["command"]) ?? "" } },
      ];
    }
    this.#commands.delete(id);
    const exit = typeof item["exit_code"] === "number" ? item["exit_code"] : undefined;
    return [
      {
        type: "tool.completed",
        id,
        name: "Bash",
        output: (str(item["aggregated_output"]) ?? "").slice(0, MAX_TOOL_OUTPUT),
        isError: exit !== undefined && exit !== 0,
      },
    ];
  }
}

const classify = createFailureClassifier({
  isAuth: isCodexAuthMessage,
  isTransient: (text) =>
    /stream disconnected before completion|\boverloaded\b|at capacity|reconnecting\.\.\. \d+\/\d+ failed/i.test(
      text,
    ),
});

/** The Codex runtime: runs one turn with `codex exec --json`, without a shell. */
export function createCodexRuntime(options: CodexRuntimeOptions = {}): AgentRuntime {
  const home = options.home ?? homedir();
  return {
    id: CODEX,
    newSessionId: () => undefined,
    classify,
    async boundary({ configDir, env, permissionMode }) {
      const bin = await findExecutable("codex", {
        override: options.bin ?? env["PINUX_CODEX_BIN"],
        env,
        home,
      });
      return {
        domains: ["chatgpt.com", "auth.openai.com"],
        needs: {
          read: [
            ...(bin ? await installReadPaths(bin) : []),
            ...(process.platform === "darwin" ? [join(home, "Library", "Preferences")] : []),
          ],
          write: [configDir],
        },
        // `codex exec` was read-only without a mode or in `plan`: the boundary keeps it so.
        readOnly: permissionMode === undefined || permissionMode === "plan",
      };
    },
    async *runTurn(input): AsyncGenerator<RuntimeEvent> {
      const bin = await findExecutable("codex", {
        override: options.bin ?? input.env["PINUX_CODEX_BIN"],
        env: input.env,
        home,
      });
      if (!bin) {
        yield {
          type: "failure",
          message:
            "Codex CLI (`codex`) was not found. Install it, or set PINUX_CODEX_BIN to its path.",
        };
        yield { type: "done", ok: false, exitCode: null, signal: null, stderr: "" };
        return;
      }
      const normalizer = new CodexStreamNormalizer(input.model);
      let last = "";
      const args = buildCodexArgs(input);
      const ca = input.boundary ? await firstReadable(CA_BUNDLES) : undefined;
      const { lines, exit, violations } = await spawnConfined(
        {
          // Inside a universe it starts through a few lines of shell that apply the two fixes, then replaces itself with codex.
          ...(input.boundary
            ? { command: "/bin/sh", args: ["-c", INSIDE, "pinux-codex", bin, ...args] }
            : { command: bin, args }),
          cwd: input.cwd,
          env: withBinOnPath(ca ? { ...input.env, PINUX_CA_BUNDLE: ca } : input.env, bin),
          input: input.prompt,
          signal: input.signal,
        },
        input.boundary,
      );
      for await (const line of lines) {
        for (const event of normalizer.push(line)) {
          if (event.type === "text.completed") last = event.text;
          yield event;
        }
      }
      const end = await exit;
      for (const violation of await violations()) yield { type: "violation", violation };
      if (end.spawnError)
        yield { type: "failure", message: `Could not run codex: ${end.spawnError}` };
      yield {
        type: "done",
        ok: normalizer.result?.ok === true,
        ...(normalizer.result?.ok ? { text: last } : {}),
        exitCode: end.code,
        signal: end.signal,
        stderr: end.stderr,
      };
    },
  };
}
