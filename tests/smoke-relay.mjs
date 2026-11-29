#!/usr/bin/env node
// Real, bounded check of the relay with TWO real accounts of the same provider. Costs a little quota (4 short turns, cheapest model).
//
//   pnpm smoke:relay -- --provider claude-code --a ~/.claude-one --b ~/.claude-two --model haiku
//
// Turn 1 runs on account A. A is paused. Turn 2 must continue the SAME session on B and remember turn 1. A control session on B
// (turn 1 and a normal turn 2) measures what a relay costs in tokens compared with a normal turn. Prints no emails or credentials.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { AccountPoolPort, AccountsPort, accountsModule } from "@pinux/accounts";
import { agentsModule, AgentsPort } from "@pinux/agents";
import { nodeUniverse, universeModule } from "@pinux/universe";
import { universeSrt } from "@pinux/universe-srt";
import { claudeCode } from "@pinux/claude-code";
import { codex } from "@pinux/codex";
import { Harness } from "@pinux/harness";

const { values } = parseArgs({
  options: {
    provider: { type: "string" },
    a: { type: "string" },
    b: { type: "string" },
    model: { type: "string" },
  },
});
if (!values.provider || !values.a || !values.b) {
  console.error(
    "Usage: pnpm smoke:relay -- --provider claude-code|codex --a <account folder> --b <another account folder> [--model <cheapest model>]",
  );
  process.exit(2);
}
const home = await mkdtemp(join(tmpdir(), "pinux-relay-home-"));
const cwd = await mkdtemp(join(tmpdir(), "pinux-relay-cwd-"));
const harness = await Harness.create({
  home,
  modules: [accountsModule(), universeModule(), agentsModule()],
  plugs: [claudeCode(), codex(), await nodeUniverse(), universeSrt()],
});
const tokens = (usage) =>
  Object.values(usage).reduce(
    (t, u) => ({
      input: t.input + u.input,
      output: t.output + u.output,
      cacheRead: t.cacheRead + u.cacheRead,
      cacheWrite: t.cacheWrite + u.cacheWrite,
    }),
    { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
  );
try {
  const accounts = harness.get(AccountsPort);
  const { account: a } = await accounts.add({
    provider: values.provider,
    label: "a",
    configDir: values.a,
  });
  const { account: b } = await accounts.add({
    provider: values.provider,
    label: "b",
    configDir: values.b,
  });
  const agents = harness.get(AgentsPort);
  const options = {
    provider: values.provider,
    cwd,
    permissionMode: "plan",
    ...(values.model ? { model: values.model } : {}),
  };

  // The relay: turn 1 on A, pause A, turn 2 follows on B.
  const session = await agents.open({ ...options, accountId: undefined });
  const first = await session.send("Remember this word: PINEAPPLE. Reply only with: ok").result;
  const idBefore = session.ref.sessionId;
  await harness.get(AccountPoolPort).pause(session.ref.accountId);
  const events = [];
  const turn = session.send("Which word did I ask you to remember? Reply only with that word.");
  for await (const e of turn) events.push(e);
  const second = await turn.result;
  const relayed = events.find((e) => e.type === "account.relayed");

  // The control: a normal second turn on B.
  const control = await agents.open({ ...options, accountId: b.id });
  await control.send("Remember this word: PINEAPPLE. Reply only with: ok").result;
  const normal = await control.send(
    "Which word did I ask you to remember? Reply only with that word.",
  ).result;

  const report = {
    firstOnA: first.accountId === a.id,
    relayEvent: relayed
      ? {
          from: relayed.from === a.id ? "A" : "?",
          to: relayed.to === b.id ? "B" : "?",
          reason: relayed.reason,
          continuity: relayed.continuity,
        }
      : null,
    turn2: {
      ok: second.ok,
      onB: second.accountId === b.id,
      remembered: /pineapple/i.test(second.text),
      text: second.text.slice(0, 80),
    },
    sameSession: idBefore !== null && idBefore === session.ref.sessionId,
    tokensRelayTurn: tokens(second.usage),
    tokensNormalTurn: tokens(normal.usage),
  };
  console.log(JSON.stringify(report, null, 2));
  process.exitCode =
    report.relayEvent &&
    report.turn2.ok &&
    report.turn2.onB &&
    report.turn2.remembered &&
    report.sameSession
      ? 0
      : 1;
} finally {
  await harness.stop();
  await rm(home, { recursive: true, force: true });
  await rm(cwd, { recursive: true, force: true });
}
