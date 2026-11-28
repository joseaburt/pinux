// A Plug of your own: a "demo" provider whose accounts are folders with a usage.json file.
// Run: node examples/03-custom-plug.ts
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  AccountProviderPort,
  AccountsPort,
  UsageReaderPort,
  accountsModule,
  stripBillingEnv,
  type AccountProvider,
  type UsageReader,
} from "@pinux/accounts";
import { Harness, bind, definePlug } from "@pinux/harness";

const folder = await mkdtemp(join(tmpdir(), "pinux-demo-"));
await mkdir(join(folder, "account"));
await writeFile(
  join(folder, "account", "usage.json"),
  JSON.stringify({ percent: 42, resetsAt: new Date(Date.now() + 3_600_000).toISOString() }),
);

const provider: AccountProvider = {
  id: "demo",
  defaultConfigDir: () => join(folder, "account"),
  isConfigDir: () => Promise.resolve(true),
  identity: () => Promise.resolve({ note: "demo account" }),
  isLoggedIn: () => Promise.resolve(true),
  loginCommand: () => ({ command: "demo", args: ["login"], env: {} }),
  processEnv: (_dir, base = {}) => stripBillingEnv(base),
  discover: () => Promise.resolve([]),
};

const reader: UsageReader = {
  id: "demo",
  async read(configDir) {
    const { percent, resetsAt } = JSON.parse(
      await readFile(join(configDir, "usage.json"), "utf8"),
    ) as { percent: number; resetsAt: string };
    return {
      status: "ok",
      fetchedAt: new Date().toISOString(),
      fiveHour: { percent, resetsAt },
      sevenDay: null,
    };
  },
  activity: () => Promise.resolve({ sessions: 0, lastActivityAt: null }),
};

const demo = definePlug({
  name: "demo",
  provides: [bind(AccountProviderPort, provider), bind(UsageReaderPort, reader)],
});
const harness = await Harness.create({
  home: join(folder, "pinux"),
  modules: [accountsModule()],
  plugs: [demo],
});
const accounts = harness.get(AccountsPort);
const { account } = await accounts.add({
  provider: "demo",
  label: "mine",
  configDir: join(folder, "account"),
});
const usage = await accounts.usage(account.id);
console.log(
  `${account.id}: ${usage.status === "ok" && usage.fiveHour ? String(usage.fiveHour.percent) : "?"}% of the 5 h window`,
);
await harness.stop();
await rm(folder, { recursive: true, force: true }); // the demo leaves nothing behind
