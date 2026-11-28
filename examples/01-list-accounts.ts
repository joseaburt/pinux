// List your accounts and what is on this machine. Run: node examples/01-list-accounts.ts
import { AccountsPort, accountsModule } from "@pinux/accounts";
import { claudeCode } from "@pinux/claude-code";
import { codex } from "@pinux/codex";
import { Harness } from "@pinux/harness";

const harness = await Harness.create({
  modules: [accountsModule()],
  plugs: [claudeCode(), codex()],
});
const accounts = harness.get(AccountsPort);

for (const account of await accounts.list()) {
  const health = await accounts.health(account.id);
  const usage = await accounts.usage(account.id);
  const five =
    usage.status === "ok" && usage.fiveHour
      ? `${String(Math.round(usage.fiveHour.percent))}% of 5 h`
      : "usage unknown";
  console.log(`${account.id}: ${health.loggedIn ? "signed in" : "signed out"}, ${five}`);
}

for (const found of await accounts.discover()) {
  console.log(
    `Not registered yet: ${found.provider} ${found.configDir} (${found.loggedIn ? "signed in" : "signed out"})`,
  );
}
await harness.stop();
