#!/usr/bin/env node
// Eval: does the model CONTINUE after a relay in the middle of an answer, without redoing what was already done?
// Costs a little quota (cheapest model, 6 cases x 2 turns). Run by hand; the report goes to docs/evals/relay-continuation-<date>.md.
//
//   pnpm eval:relay -- --provider claude-code --dir ~/.claude-work --model haiku
//
// For each case it runs a turn on a temporary folder, interrupts it where `cutAfter` says (a real abort, as a limit would), and then
// sends the REAL continuation message (`continuationMessage`) on the same session. The scorer reads the event stream: no model judges.
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
// The plugs are siblings of this package; they are not its dependencies, so they are imported by path.
import { AccountsPort, accountsModule } from "../../../accounts/dist/index.js";
import { agentsModule, AgentsPort, continuationMessage } from "../../dist/index.js";
import { nodeUniverse, universeModule } from "../../../universe/dist/index.js";
import { universeSrt } from "../../../universe-srt/dist/index.js";
import { claudeCode } from "../../../claude-code/dist/index.js";
import { codex } from "../../../codex/dist/index.js";
import { Harness } from "../../../harness/dist/index.js";
import { CASES } from "./cases.mjs";
import { scoreContinues, scoreSideEffects } from "./score.mjs";

const { values } = parseArgs({
  options: {
    provider: { type: "string" },
    dir: { type: "string" },
    model: { type: "string" },
    only: { type: "string" },
    out: { type: "string" },
  },
});
if (!values.provider || !values.dir) {
  console.error(
    "Usage: pnpm eval:relay -- --provider claude-code|codex --dir <account folder> [--model <cheapest model>] [--only <case id>] [--out <report.json>]",
  );
  process.exit(2);
}
const home = await mkdtemp(join(tmpdir(), "pinux-eval-home-"));
const harness = await Harness.create({
  home,
  modules: [accountsModule(), universeModule(), agentsModule()],
  plugs: [claudeCode(), codex(), await nodeUniverse(), universeSrt()],
});
const results = [];
try {
  const { account } = await harness
    .get(AccountsPort)
    .add({ provider: values.provider, label: "eval", configDir: values.dir });
  for (const c of CASES.filter((x) => !values.only || x.id === values.only)) {
    const cwd = await mkdtemp(join(tmpdir(), "pinux-eval-cwd-"));
    const session = await harness.get(AgentsPort).open({
      provider: values.provider,
      cwd,
      accountId: account.id,
      permissionMode: "acceptEdits",
      ...(values.model ? { model: values.model } : {}),
    });
    // 1. The turn that gets cut.
    const controller = new AbortController();
    const progress = { text: "", tools: [] };
    const turn = session.send(c.prompt, { signal: controller.signal });
    for await (const e of turn) {
      if (e.type === "text.delta") progress.text += e.text;
      if (e.type === "text.completed" && progress.text === "") progress.text = e.text;
      if (e.type === "tool.started")
        progress.tools.push({ name: e.name, input: e.input, done: false });
      if (e.type === "tool.completed") {
        const t = progress.tools.find((x) => !x.done);
        if (t) t.done = true;
      }
      const cut = c.cutAfter;
      if (
        (cut.chars && progress.text.length >= cut.chars) ||
        (cut.tool === "start" && progress.tools.length > 0) ||
        (cut.tool === "finish" && progress.tools.some((t) => t.done))
      ) {
        controller.abort();
      }
    }
    await turn.result;
    // 2. The continuation, with the real message.
    const message = continuationMessage({
      from: "account-a",
      to: "account-b",
      forked: false,
      progress,
    });
    const events = [];
    const next = session.send(message);
    for await (const e of next) events.push(e);
    const outcome = await next.result;
    const a = scoreSideEffects({ interrupted: progress.tools, events });
    const b = scoreContinues({ delivered: progress.text, text: outcome.text });
    results.push({
      id: c.id,
      kind: c.kind,
      a,
      b,
      delivered: progress.text.slice(0, 80),
      answer: outcome.text.slice(0, 120),
      ok: outcome.ok,
    });
    await rm(cwd, { recursive: true, force: true });
  }
  const passA = results.filter((r) => r.a.ok).length;
  const passB = results.filter((r) => r.b.ok).length;
  const report = JSON.stringify(
    {
      provider: values.provider,
      model: values.model ?? "default",
      cases: results,
      tokens: await harness.get(AccountsPort).tokenUsage(account.id),
      a: `${passA}/${results.length}`,
      b: `${passB}/${results.length}`,
      bar: "a 6/6 and b >= 5/6",
    },
    null,
    2,
  );
  console.log(report);
  if (values.out) await writeFile(values.out, report);
  process.exitCode = passA === results.length && passB >= Math.min(5, results.length) ? 0 : 1;
} finally {
  await harness.stop();
  await rm(home, { recursive: true, force: true });
}
