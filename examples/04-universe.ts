// An agent inside its universe: the folder it works in, one more folder it may only read, and one host it may call.
// Run: node examples/04-universe.ts --account ~/.claude-one [--zone ../shared:read] [--zone <path>:<level>…]
import { parseArgs } from "node:util";
import { AccountsPort, accountsModule } from "@pinux/accounts";
import { AgentsPort, agentsModule } from "@pinux/agents";
import { claudeCode } from "@pinux/claude-code";
import { Harness } from "@pinux/harness";
import { nodeUniverse, universeModule } from "@pinux/universe";
import { universeSrt } from "@pinux/universe-srt";

const { values } = parseArgs({
  options: { account: { type: "string" }, zone: { type: "string", multiple: true } },
});
if (!values.account)
  throw new Error("Usage: node examples/04-universe.ts --account <account folder>");
const zones = (values.zone ?? []).map((text) => {
  const at = text.lastIndexOf(":");
  return { path: text.slice(0, at), level: text.slice(at + 1) as "read" | "read-write" };
});

const harness = await Harness.create({
  modules: [accountsModule(), universeModule(), agentsModule()],
  // `universeSrt()` makes the operating system enforce the universe. Without it, `open` refuses to start.
  plugs: [claudeCode(), await nodeUniverse(), universeSrt()],
});
await harness
  .get(AccountsPort)
  .add({ provider: "claude-code", label: "me", configDir: values.account });

const session = await harness.get(AgentsPort).open({
  provider: "claude-code",
  cwd: process.cwd(), // the universe: read and write here, nowhere else
  model: "haiku",
  universe: { zones, allowDomains: ["registry.npmjs.org"], origin: "option" },
});

for await (const event of session.send("Reply with one word: hello")) {
  if (event.type === "universe.ready") {
    console.log(
      `universe: ${event.universe.root} · ${String(event.universe.zones.length)} zone(s)`,
    );
    console.log(`network: ${event.universe.allowedDomains.map((d) => d.pattern).join(", ")}`);
  }
  // What the boundary stopped. The turn goes on: the tool that tried just failed.
  if (event.type === "universe.violation") console.log(`blocked: ${event.kind} ${event.target}`);
  if (event.type === "text.completed") console.log(event.text);
}
await harness.stop();
