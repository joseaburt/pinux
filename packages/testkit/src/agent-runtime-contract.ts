import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentRuntime, RuntimeEvent, TurnInput } from "@pinux/agents";
import type { Confinement, SpawnSpec, Universe, UniverseViolation } from "@pinux/universe";
import { describe, expect, it } from "vitest";
import type { FakeCli, FakeTurn } from "./fake-cli.js";

export interface AgentRuntimeFixture {
  runtime: AgentRuntime;
  cli: FakeCli;
  cwd: string;
  /** Scripts in this CLI's own protocol, so the same checks run against every provider. */
  scripts: {
    /** The session starts, `text` is answered, the turn ends well. */
    text(text: string): FakeTurn;
    /** The agent runs a tool, gets its result, then answers "done". */
    tool(): FakeTurn;
    /** The CLI fails with `message` before saying anything. */
    limit(message: string): FakeTurn;
    /** Some text comes out, then the CLI fails with `message`. */
    limitMidway(message: string): FakeTurn;
    /** The CLI says the account has no session. */
    authError(): FakeTurn;
    /** The process dies for no reason after some output. */
    crash(): FakeTurn;
    /** The session starts and then the process waits for a signal. */
    hang(): FakeTurn;
  };
  /** Tells whether the command line of a fake invocation resumes that session. */
  resumes(args: string[], sessionId: string): boolean;
  /** A recognized limit message of this CLI, with the reset time written in it as `HH:MM` (24 h, local time). */
  limitSample: { message: string; resetsAtHour: number; resetsAtMinute: number };
  /** The environment variable that selects the account folder (`CLAUDE_CONFIG_DIR`, `CODEX_HOME`). */
  configEnvVar: "CLAUDE_CONFIG_DIR" | "CODEX_HOME";
}

async function collect(runtime: AgentRuntime, input: TurnInput): Promise<RuntimeEvent[]> {
  const events: RuntimeEvent[] = [];
  for await (const event of runtime.runTurn(input)) events.push(event);
  return events;
}

const doneOf = (events: RuntimeEvent[]): Extract<RuntimeEvent, { type: "done" }> => {
  const done = events.findLast((e) => e.type === "done");
  if (!done) throw new Error("the runtime never reported `done`");
  return done;
};

/** The tests every `AgentRuntime` Plug must pass. Uses the fake CLIs: no model is called. */
export function agentRuntimeContract(
  name: string,
  setup: () => Promise<AgentRuntimeFixture>,
): void {
  describe(`AgentRuntime contract: ${name}`, () => {
    const baseInput = (f: AgentRuntimeFixture, extra: Partial<TurnInput> = {}): TurnInput => ({
      env: { ...f.cli.env, PATH: process.env["PATH"], [f.configEnvVar]: "/account/folder" },
      cwd: f.cwd,
      prompt: "say hello",
      sessionId: f.runtime.newSessionId() ?? null,
      started: false,
      ...extra,
    });

    it("streams a session, the text and a good ending", async () => {
      const f = await setup();
      await f.cli.script([f.scripts.text("hello there")]);
      const events = await collect(f.runtime, baseInput(f));
      expect(events.find((e) => e.type === "session")).toBeDefined();
      expect(events.findLast((e) => e.type === "text.completed")).toMatchObject({
        text: "hello there",
      });
      const done = doneOf(events);
      expect(done.ok).toBe(true);
      expect(done.exitCode).toBe(0);
      expect(done.text ?? "").toBe("hello there");
      expect(events.findLast((e) => e.type === "usage")).toBeDefined();
    });

    it("pairs a tool call with its result", async () => {
      const f = await setup();
      await f.cli.script([f.scripts.tool()]);
      const events = await collect(f.runtime, baseInput(f));
      const started = events.find((e) => e.type === "tool.started");
      const completed = events.find((e) => e.type === "tool.completed");
      expect(started).toBeDefined();
      expect(completed).toBeDefined();
      if (started?.type === "tool.started" && completed?.type === "tool.completed") {
        expect(completed.id).toBe(started.id);
        expect(completed.isError).toBe(false);
      }
      expect(doneOf(events).ok).toBe(true);
    });

    it("keeps the session on the second turn", async () => {
      const f = await setup();
      await f.cli.script([f.scripts.text("one"), f.scripts.text("two")]);
      const first = await collect(f.runtime, baseInput(f));
      const session = first.find((e) => e.type === "session");
      expect(session?.type === "session" ? session.sessionId : undefined).toBeTruthy();
      const sessionId = session?.type === "session" ? session.sessionId : "";
      const second = await collect(
        f.runtime,
        baseInput(f, { sessionId, started: true, prompt: "again" }),
      );
      expect(doneOf(second).ok).toBe(true);
      const calls = await f.cli.invocations();
      expect(calls).toHaveLength(2);
      expect(f.resumes(calls[1]?.args ?? [], sessionId)).toBe(true);
      expect(f.resumes(calls[0]?.args ?? [], sessionId)).toBe(false);
    });

    it("runs in the folder it is given, with exactly the environment it is given, and sends the prompt through stdin", async () => {
      const f = await setup();
      await f.cli.script([f.scripts.text("ok")]);
      const prompt = 'tricky $(touch /tmp/pinux-pwned); echo "a b" `id`';
      await collect(
        f.runtime,
        baseInput(f, { prompt, env: { ...baseInput(f).env, ANTHROPIC_API_KEY: undefined } }),
      );
      const [call] = await f.cli.invocations();
      expect(call?.prompt).toBe(prompt);
      expect(call?.args.join(" ")).not.toContain("tricky");
      expect(call?.cwd.endsWith(f.cwd.split("/").at(-1) ?? "")).toBe(true);
      expect(call?.env[f.configEnvVar]).toBe("/account/folder");
      expect(call?.env.hasAnthropicKey).toBe(false);
      expect(call?.env.hasOpenaiKey).toBe(false);
    });

    it("kills the process when the signal aborts and reports it as not ok", async () => {
      const f = await setup();
      await f.cli.script([f.scripts.hang()]);
      const controller = new AbortController();
      const events: RuntimeEvent[] = [];
      const started = Date.now();
      for await (const event of f.runtime.runTurn(baseInput(f, { signal: controller.signal }))) {
        events.push(event);
        if (event.type === "session") controller.abort();
      }
      const done = doneOf(events);
      expect(done.ok).toBe(false);
      expect(Date.now() - started).toBeLessThan(10_000);
    });

    it("recognizes a limit before any output and reads its reset time", async () => {
      const f = await setup();
      await f.cli.script([f.scripts.limit(f.limitSample.message)]);
      const events = await collect(f.runtime, baseInput(f));
      const done = doneOf(events);
      expect(done.ok).toBe(false);
      const said = [
        ...events.flatMap((e) => (e.type === "failure" ? [e.message] : [])),
        done.stderr,
      ].join("\n");
      const failure = f.runtime.classify({ said, exitCode: done.exitCode, signal: done.signal });
      expect(failure.kind).toBe("quota-limit");
      const resets = new Date(failure.resetsAt ?? "");
      expect([resets.getHours(), resets.getMinutes()]).toEqual([
        f.limitSample.resetsAtHour,
        f.limitSample.resetsAtMinute,
      ]);
    });

    it("recognizes a limit that cuts the turn halfway, keeping what was said", async () => {
      const f = await setup();
      await f.cli.script([f.scripts.limitMidway(f.limitSample.message)]);
      const events = await collect(f.runtime, baseInput(f));
      const done = doneOf(events);
      expect(done.ok).toBe(false);
      expect(events.some((e) => e.type === "text.completed" || e.type === "text.delta")).toBe(true);
      const said = [
        ...events.flatMap((e) => (e.type === "failure" ? [e.message] : [])),
        done.stderr,
      ].join("\n");
      expect(f.runtime.classify({ said, exitCode: done.exitCode, signal: done.signal }).kind).toBe(
        "quota-limit",
      );
    });

    it("recognizes a signed-out account", async () => {
      const f = await setup();
      await f.cli.script([f.scripts.authError()]);
      const events = await collect(f.runtime, baseInput(f));
      const done = doneOf(events);
      expect(done.ok).toBe(false);
      const said = [
        ...events.flatMap((e) => (e.type === "failure" ? [e.message] : [])),
        done.stderr,
      ].join("\n");
      expect(f.runtime.classify({ said, exitCode: done.exitCode, signal: done.signal }).kind).toBe(
        "auth",
      );
    });

    it("treats a process that dies for no reason as unknown, never as a quota problem", async () => {
      const f = await setup();
      await f.cli.script([f.scripts.crash()]);
      const events = await collect(f.runtime, baseInput(f));
      const done = doneOf(events);
      expect(done.ok).toBe(false);
      expect(done.signal).toBe("SIGKILL");
      const said = [
        ...events.flatMap((e) => (e.type === "failure" ? [e.message] : [])),
        done.stderr,
      ].join("\n");
      expect(f.runtime.classify({ said, exitCode: done.exitCode, signal: done.signal }).kind).toBe(
        "unknown",
      );
    });

    it("reports a CLI that cannot be started as a failure, not as an exception", async () => {
      const f = await setup();
      const runtime = Object.create(f.runtime) as AgentRuntime;
      const events = await collect(runtime, baseInput(f, { cwd: "/definitely/not/a/folder" }));
      expect(doneOf(events).ok).toBe(false);
    });

    describe("inside a boundary", () => {
      const universe: Universe = {
        root: "/work",
        level: "read-write",
        zones: [],
        allowedDomains: [],
        protectedPaths: [],
      };
      const stopped: UniverseViolation = {
        kind: "file",
        access: "read",
        target: "/secret",
        rule: "outside",
        via: "os",
      };
      /** A confinement that starts the process as it is and remembers what it was asked. */
      const recording = (): Confinement & { wrapped: SpawnSpec[]; finished: number } => {
        const wrapped: SpawnSpec[] = [];
        const state = { finished: 0 };
        return {
          id: "recording",
          wrapped,
          get finished() {
            return state.finished;
          },
          available: () => Promise.resolve({ available: true }),
          wrap: (spec) => {
            wrapped.push(spec);
            return Promise.resolve({
              spec,
              finish: () => {
                state.finished += 1;
                return Promise.resolve([stopped]);
              },
            });
          },
        };
      };

      it("says what its CLI needs: its provider's domains, its account folder, and what read-only means", async () => {
        const f = await setup();
        const input = { configDir: "/account/folder", env: { PATH: process.env["PATH"] } };
        const edit = await f.runtime.boundary({ ...input, permissionMode: "acceptEdits" });
        expect(edit.domains.length).toBeGreaterThan(0);
        expect(edit.domains.every((d) => /^[a-z0-9.-]+\.[a-z]+$/.test(d))).toBe(true);
        expect(edit.needs.write).toContain("/account/folder");
        expect(edit.readOnly).toBe(false);
        const plan = await f.runtime.boundary({ ...input, permissionMode: "plan" });
        expect(typeof plan.readOnly).toBe("boolean");
      });

      it("starts its CLI through the boundary and reports what the boundary stopped", async () => {
        const f = await setup();
        await f.cli.script([f.scripts.text("inside")]);
        const confinement = recording();
        // A real account folder: a CLI inside a boundary prepares files there.
        const account = await mkdtemp(join(tmpdir(), "pinux-contract-account-"));
        const input = baseInput(f, {
          boundary: { confinement, universe, needs: { read: [], write: [] } },
        });
        const events = await collect(f.runtime, {
          ...input,
          env: { ...input.env, [f.configEnvVar]: account },
        });
        expect(confinement.wrapped).toHaveLength(1);
        expect(confinement.wrapped[0]?.cwd).toBe(f.cwd);
        expect(confinement.finished).toBe(1);
        expect(events.filter((e) => e.type === "violation")).toEqual([
          { type: "violation", violation: stopped },
        ]);
        expect(doneOf(events).ok).toBe(true);
        // The boundary is the last thing to speak: nothing comes after the end of the turn.
        expect(events.at(-1)?.type).toBe("done");
      });

      it("does not touch a boundary when it has none", async () => {
        const f = await setup();
        await f.cli.script([f.scripts.text("free")]);
        const events = await collect(f.runtime, baseInput(f));
        expect(events.some((e) => e.type === "violation")).toBe(false);
      });
    });
  });
}
