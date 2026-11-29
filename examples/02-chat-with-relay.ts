// Two accounts, one conversation. Account A is paused after the first turn and the second turn goes on in B.
// Run: node examples/02-chat-with-relay.ts --a ~/.claude-one --b ~/.claude-two
// The agent runs inside its universe: this folder. `--zone <path>:<read|read-write>` lets it see one more (repeat it).
import { parseArgs } from "node:util";
import { AccountPoolPort, AccountsPort, accountsModule } from "@pinux/accounts";
import { AgentsPort, agentsModule } from "@pinux/agents";
import { nodeUniverse, universeModule } from "@pinux/universe";
import { universeSrt } from "@pinux/universe-srt";
import { claudeCode } from "@pinux/claude-code";
import { Harness } from "@pinux/harness";

const { values } = parseArgs({
  options: {
    a: { type: "string" },
    b: { type: "string" },
    zone: { type: "string", multiple: true },
  },
});
const zones = (values.zone ?? []).map((text) => {
  const at = text.lastIndexOf(":");
  return { path: text.slice(0, at), level: text.slice(at + 1) as "read" | "read-write" };
});
if (!values.a || !values.b)
  throw new Error(
    "Usage: node examples/02-chat-with-relay.ts --a <account folder> --b <another account folder>",
  );

const harness = await Harness.create({
  modules: [accountsModule(), universeModule(), agentsModule()],
  plugs: [claudeCode(), await nodeUniverse(), universeSrt()],
});
const accounts = harness.get(AccountsPort);
await accounts.add({ provider: "claude-code", label: "a", configDir: values.a });
await accounts.add({ provider: "claude-code", label: "b", configDir: values.b });

const session = await harness.get(AgentsPort).open({
  provider: "claude-code",
  cwd: process.cwd(),
  model: "haiku",
  universe: { zones, origin: "option" },
});
console.log(
  `> Remember the word PINEAPPLE.\n${(await session.send("Remember the word PINEAPPLE. Reply only: ok").result).text}`,
);

await harness.get(AccountPoolPort).pause(session.ref.accountId); // as if its limit was reached

console.log("> Which word?");
for await (const event of session.send(
  "Which word did I ask you to remember? Reply only with that word.",
)) {
  if (event.type === "account.relayed")
    console.log(
      `(Switched account: ${event.from} → ${event.to}. This reply may be slower and use more tokens.)`,
    );
  if (event.type === "text.completed") console.log(event.text);
}
await harness.stop();
