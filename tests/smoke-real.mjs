#!/usr/bin/env node
// Real, bounded check: two short turns with ONE real account. It costs a little quota (use the cheapest model). Not part of CI.
//
//   pnpm smoke:real -- --provider claude-code --dir ~/.claude-work --model haiku
//   pnpm smoke:real -- --provider codex --dir ~/.codex
//
// It uses a temporary harness home and an empty temporary folder; it only reads the account folder (the CLI itself writes its
// session there, as always). It prints no emails and no credentials.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { accountsModule, AccountsPort } from "@pinux/accounts";
import { agentsModule, AgentsPort } from "@pinux/agents";
import { nodeUniverse, universeModule } from "@pinux/universe";
import { universeSrt } from "@pinux/universe-srt";
import { claudeCode } from "@pinux/claude-code";
import { codex } from "@pinux/codex";
import { Harness } from "@pinux/harness";

const { values } = parseArgs({
  options: { provider: { type: "string" }, dir: { type: "string" }, model: { type: "string" } },
});
if (!values.provider || !values.dir) {
  console.error(
    "Usage: pnpm smoke:real -- --provider claude-code|codex --dir <account folder> [--model <cheapest model>]",
  );
  process.exit(2);
}
const home = await mkdtemp(join(tmpdir(), "pinux-smoke-home-"));
const cwd = await mkdtemp(join(tmpdir(), "pinux-smoke-cwd-"));
const harness = await Harness.create({
  home,
  modules: [accountsModule(), universeModule(), agentsModule()],
  plugs: [claudeCode(), codex(), await nodeUniverse(), universeSrt()],
});
try {
  const accounts = harness.get(AccountsPort);
  const { account } = await accounts.add({
    provider: values.provider,
    label: "smoke",
    configDir: values.dir,
  });
  const session = await harness.get(AgentsPort).open({
    provider: values.provider,
    cwd,
    accountId: account.id,
    permissionMode: "plan",
    ...(values.model ? { model: values.model } : {}),
  });
  const startedAt = Date.now();
  const first = await session.send("Responde solo: hola").result;
  const idAfterFirst = session.ref.sessionId;
  const second = await session.send("¿Qué te pedí antes? Responde en 5 palabras").result;
  const report = {
    turn1: { ok: first.ok, text: first.text.slice(0, 200), failure: first.failure },
    turn2: { ok: second.ok, text: second.text.slice(0, 200), failure: second.failure },
    sameSession: idAfterFirst !== null && idAfterFirst === session.ref.sessionId,
    tokensRecorded: await accounts.tokenUsage(account.id),
    seconds: Math.round((Date.now() - startedAt) / 100) / 10,
  };
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = first.ok && second.ok && report.sameSession ? 0 : 1;
} finally {
  await harness.stop();
  await rm(home, { recursive: true, force: true });
  await rm(cwd, { recursive: true, force: true });
}
