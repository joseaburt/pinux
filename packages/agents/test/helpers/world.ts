import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  AccountPoolPort,
  AccountProviderPort,
  AccountsPort,
  UsageReaderPort,
  accountsModule,
  type AccountProvider,
  type UsageReader,
} from "@pinux/accounts";
import { bind, definePlug, Harness } from "@pinux/harness";
import { ConfinementPort, nodeUniverse, universeModule, type Confinement } from "@pinux/universe";
import {
  AgentRuntimePort,
  AgentsPort,
  SessionMoverPort,
  type MoveResult,
  type SessionMover,
  agentsModule,
  createFailureClassifier,
  type AgentRuntime,
  type RuntimeEvent,
  type TurnInput,
} from "../../src/index.js";

export const tempDir = (prefix: string): Promise<string> => mkdtemp(join(tmpdir(), prefix));

/** A provider whose accounts count as signed in when their folder has a `session` file. */
export function fakeProvider(id = "fake"): AccountProvider {
  return {
    id,
    defaultConfigDir: () => "/nonexistent-home/.fake",
    isConfigDir: () => Promise.resolve(true),
    identity: () => Promise.resolve(undefined),
    isLoggedIn: async (dir) =>
      (await import("node:fs/promises")).stat(join(dir, "session")).then(
        () => true,
        () => false,
      ),
    loginCommand: () => ({ command: id, args: [], env: {} }),
    processEnv: (dir, base = {}) => ({ env: { ...base, FAKE_DIR: dir }, removed: [] }),
    discover: () => Promise.resolve([]),
  };
}

export const fakeReader = (id = "fake"): UsageReader => ({
  id,
  read: () => Promise.resolve({ status: "unavailable", reason: "no usage in tests" }),
  activity: () => Promise.resolve({ sessions: 0, lastActivityAt: null }),
});

/** A mover that records what it was asked and answers with a scripted result. */
export class ScriptedMover implements SessionMover {
  readonly id: string;
  readonly moves: { sessionId: string; from: string; to: string }[] = [];
  holds = true;
  result: MoveResult | Error = { status: "copied", sessionId: "S1" };

  constructor(id = "fake") {
    this.id = id;
  }

  has(): Promise<boolean> {
    return Promise.resolve(this.holds);
  }

  move(input: { sessionId: string; from: string; to: string }): Promise<MoveResult> {
    this.moves.push(input);
    return this.result instanceof Error
      ? Promise.reject(this.result)
      : Promise.resolve({
          ...this.result,
          sessionId: this.result.status === "forked" ? this.result.sessionId : input.sessionId,
        });
  }
}

export type ScriptedTurn = RuntimeEvent[] | ((input: TurnInput) => AsyncIterable<RuntimeEvent>);

/** A runtime that plays the scripted turns in order and records what it was asked. No process, no model. */
export class ScriptedRuntime implements AgentRuntime {
  readonly id: string;
  readonly calls: TurnInput[] = [];
  readonly turns: ScriptedTurn[] = [];
  readonly newSessionId: () => string | undefined;
  readonly classify = createFailureClassifier({
    isAuth: (t) => /not logged in/i.test(t),
    isTransient: (t) => /overloaded/i.test(t),
  });

  constructor(id = "fake", options: { sessionId?: string | undefined } = {}) {
    this.id = id;
    this.newSessionId = () => options.sessionId;
  }

  /** What `boundary` was asked, and what it answers. */
  readonly boundaryCalls: Parameters<AgentRuntime["boundary"]>[0][] = [];
  boundaryAnswer: Awaited<ReturnType<AgentRuntime["boundary"]>> = {
    domains: ["fake.test"],
    needs: { read: [], write: [] },
    readOnly: false,
  };
  boundary(input: Parameters<AgentRuntime["boundary"]>[0]) {
    this.boundaryCalls.push(input);
    return Promise.resolve(this.boundaryAnswer);
  }

  async *runTurn(input: TurnInput): AsyncGenerator<RuntimeEvent> {
    this.calls.push(input);
    const turn = this.turns.shift() ?? ok("default answer");
    if (typeof turn === "function") yield* turn(input);
    else yield* turn;
  }
}

/** A boundary that confines nothing: these tests are about turns and relays, not about the sandbox. It records the calls. */
export function recordingConfinement(): Confinement & {
  wrapped: { command: string; cwd: string; universeRoot: string }[];
} {
  const wrapped: { command: string; cwd: string; universeRoot: string }[] = [];
  return {
    id: "recording",
    wrapped,
    available: () => Promise.resolve({ available: true }),
    wrap: (spec, universe) => {
      wrapped.push({ command: spec.command, cwd: spec.cwd, universeRoot: universe.root });
      return Promise.resolve({ spec, finish: () => Promise.resolve([]) });
    },
  };
}

export const ok = (text: string, extra: RuntimeEvent[] = []): RuntimeEvent[] => [
  { type: "session", sessionId: "S1" },
  { type: "text.delta", text },
  { type: "text.completed", text },
  ...extra,
  { type: "done", ok: true, text, exitCode: 0, signal: null, stderr: "" },
];

export const failing = (message: string, exitCode = 1): RuntimeEvent[] => [
  { type: "session", sessionId: "S1" },
  { type: "failure", message },
  { type: "done", ok: false, exitCode, signal: null, stderr: "" },
];

export async function world(
  options: {
    runtime?: ScriptedRuntime;
    mover?: ScriptedMover;
    home?: string;
    accounts?: string[];
    remember?: boolean;
    confinement?: Confinement | null;
  } = {},
) {
  const home = options.home ?? (await tempDir("pinux-agents-"));
  const userHome = await tempDir("pinux-agents-user-");
  const runtime = options.runtime ?? new ScriptedRuntime();
  const confinement =
    options.confinement === undefined ? recordingConfinement() : options.confinement;
  const plug = definePlug({
    name: runtime.id,
    provides: [
      bind(AccountProviderPort, fakeProvider(runtime.id)),
      bind(UsageReaderPort, fakeReader(runtime.id)),
      bind(AgentRuntimePort, runtime),
      ...(options.mover ? [bind(SessionMoverPort, options.mover)] : []),
    ],
  });
  const harness = await Harness.create({
    home,
    modules: [
      accountsModule({ env: {} }),
      universeModule(),
      agentsModule({ rememberSessions: options.remember ?? true }),
    ],
    plugs: [
      plug,
      await nodeUniverse(),
      ...(confinement
        ? [
            definePlug({
              name: "confinement",
              provides: [bind(ConfinementPort, confinement)],
            }),
          ]
        : []),
    ],
  });
  const accounts = harness.get(AccountsPort);
  const pool = harness.get(AccountPoolPort);
  const agents = harness.get(AgentsPort);
  for (const label of options.accounts ?? ["a"]) {
    const dir = join(userHome, label);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "session"), "");
    await accounts.add({ provider: runtime.id, label, configDir: dir });
  }
  return { harness, accounts, pool, agents, runtime, home, userHome, cwd: userHome, confinement };
}
