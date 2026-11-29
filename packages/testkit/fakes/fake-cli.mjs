// Shared engine of the fake CLIs. They talk the same protocol as the real ones (claude stream-json, codex exec --json) but never
// call a model or spend quota. A script file (env FAKE_<KIND>_SCRIPT) holds { "turns": [ { "steps": [...] } ] }: each invocation takes the
// first turn; with none left it plays the default. Steps:
//   { emit: {...} }      one JSON line ("$SESSION" inside a string becomes the session id; "$N" the turn number of the session)
//   { emitRaw: "text" }  one raw line         { wait: 50 }        sleep
//   { stderr: "text" }   write to stderr       { exit: 1 }         exit with that code
//   { waitForSignal: true } hang until killed  { die: "SIGKILL" }  kill itself
//   { probe: { report, read: [paths], write: [paths] } }  try to read and write, and save what happened as JSON in `report`
// FAKE_<KIND>_LOG (FAKE_CLAUDE_LOG, FAKE_CODEX_LOG) is a file where each invocation appends { args, prompt, cwd, env } as one JSON line.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";

/** What happened when this process tried to read and write: the data it read and the error codes. Nothing is thrown. */
function probe({ report, read = [], write = [] }) {
  const outcome = { read: {}, write: {} };
  for (const path of read) {
    try {
      outcome.read[path] = { ok: true, data: readFileSync(path, "utf8") };
    } catch (error) {
      outcome.read[path] = { ok: false, code: error.code ?? String(error) };
    }
  }
  for (const path of write) {
    try {
      writeFileSync(path, "written by the fake");
      outcome.write[path] = { ok: true };
    } catch (error) {
      outcome.write[path] = { ok: false, code: error.code ?? String(error) };
    }
  }
  writeFileSync(report, JSON.stringify(outcome));
}

export async function runFake({ kind, defaultSteps, sessionFromArgs, persist }) {
  const prefix = `FAKE_${kind.toUpperCase()}`;
  const LOG = process.env[`${prefix}_LOG`];
  const SCRIPT = process.env[`${prefix}_SCRIPT`];
  const args = process.argv.slice(2);
  process.on("SIGTERM", () => process.exit(143));
  process.on("SIGINT", () => process.exit(130));
  // Hygiene: never outlive the parent and never run longer than two minutes.
  const parent = process.ppid;
  setInterval(() => process.ppid !== parent && process.exit(129), 1000).unref();
  setTimeout(() => process.exit(124), 120_000).unref();

  let prompt = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) prompt += chunk;

  const session = sessionFromArgs(args);
  let turnNumber = 1;
  if (LOG) {
    if (existsSync(LOG)) {
      const before = readFileSync(LOG, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l));
      turnNumber = before.filter((b) => b.session === session).length + 1;
    }
    appendFileSync(
      LOG,
      JSON.stringify({
        kind,
        args,
        session,
        prompt,
        cwd: process.cwd(),
        env: {
          CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR ?? null,
          CODEX_HOME: process.env.CODEX_HOME ?? null,
          hasAnthropicKey: process.env.ANTHROPIC_API_KEY !== undefined,
          hasOpenaiKey: process.env.OPENAI_API_KEY !== undefined,
          hasSecretLike: process.env.PINUX_TEST_TOKEN !== undefined,
          httpsProxy: process.env.HTTPS_PROXY ?? null,
          codexCaCertificate: process.env.CODEX_CA_CERTIFICATE ?? null,
        },
      }) + "\n",
    );
  }

  // Like the real CLI: the session lives in the account folder, and resuming a session that is not there fails.
  const missing = persist?.({ args, session, prompt });
  let steps = missing ?? defaultSteps;
  if (!missing && SCRIPT && existsSync(SCRIPT)) {
    const script = JSON.parse(readFileSync(SCRIPT, "utf8"));
    const next = script.turns?.shift();
    writeFileSync(SCRIPT, JSON.stringify(script));
    if (next) steps = next.steps;
  }

  const fill = (value) =>
    JSON.parse(
      JSON.stringify(value)
        .replaceAll("$SESSION", session ?? "")
        .replaceAll('"$N"', String(turnNumber))
        .replaceAll("$N", String(turnNumber)),
    );
  const out = (line) => new Promise((resolve) => process.stdout.write(`${line}\n`, resolve));
  for (const step of steps) {
    if ("emit" in step) await out(JSON.stringify(fill(step.emit)));
    else if ("emitRaw" in step) await out(step.emitRaw);
    else if ("wait" in step) await new Promise((r) => setTimeout(r, step.wait));
    else if ("stderr" in step) process.stderr.write(step.stderr);
    else if ("waitForSignal" in step) await new Promise(() => setInterval(() => undefined, 1000));
    else if ("probe" in step) probe(step.probe);
    else if ("die" in step) process.kill(process.pid, step.die);
    else if ("exit" in step) process.exit(step.exit);
  }
  process.exit(0);
}
