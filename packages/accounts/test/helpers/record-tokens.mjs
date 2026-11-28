// Child process for the concurrency test: records tokens on the account "fake-work" `times` times.
import { Harness, definePlug, bind } from "@pinux/harness";
import {
  accountsModule,
  AccountProviderPort,
  AccountsPort,
  UsageReaderPort,
} from "../../dist/index.js";

const [home, , times] = process.argv.slice(2);
const provider = {
  id: "fake",
  defaultConfigDir: () => "/nowhere",
  isConfigDir: () => Promise.resolve(true),
  identity: () => Promise.resolve(undefined),
  isLoggedIn: () => Promise.resolve(false),
  loginCommand: () => ({ command: "fake", args: [], env: {} }),
  processEnv: () => ({ env: {}, removed: [] }),
  discover: () => Promise.resolve([]),
};
const reader = {
  id: "fake",
  read: () => Promise.resolve({ status: "unavailable", reason: "none" }),
  activity: () => Promise.resolve({ sessions: 0, lastActivityAt: null }),
};
const plug = definePlug({
  name: "fake",
  provides: [bind(AccountProviderPort, provider), bind(UsageReaderPort, reader)],
});
const harness = await Harness.create({ home, modules: [accountsModule()], plugs: [plug] });
const accounts = harness.get(AccountsPort);
for (let i = 0; i < Number(times); i++)
  await accounts.recordTokenUsage("fake-work", "shared", { input: 1, output: 2 });
await harness.stop();
