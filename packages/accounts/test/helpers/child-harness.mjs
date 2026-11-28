// Shared by the child-process tests: a harness over the same home, with a fake provider whose accounts count as signed in.
import { Harness, bind, definePlug } from "@pinux/harness";
import {
  AccountPoolPort,
  AccountProviderPort,
  AccountsPort,
  UsageReaderPort,
  accountsModule,
} from "../../dist/index.js";

const provider = {
  id: "fake",
  defaultConfigDir: () => "/nowhere",
  isConfigDir: () => Promise.resolve(true),
  identity: () => Promise.resolve(undefined),
  isLoggedIn: () => Promise.resolve(true),
  loginCommand: () => ({ command: "fake", args: [], env: {} }),
  processEnv: (dir, base = {}) => ({ env: { ...base, FAKE_DIR: dir }, removed: [] }),
  discover: () => Promise.resolve([]),
};
const reader = {
  id: "fake",
  read: () => Promise.resolve({ status: "unavailable", reason: "none" }),
  activity: () => Promise.resolve({ sessions: 0, lastActivityAt: null }),
};

export async function startChild(home) {
  const plug = definePlug({
    name: "fake",
    provides: [bind(AccountProviderPort, provider), bind(UsageReaderPort, reader)],
  });
  const harness = await Harness.create({
    home,
    modules: [accountsModule({ env: {} })],
    plugs: [plug],
  });
  return { harness, accounts: harness.get(AccountsPort), pool: harness.get(AccountPoolPort) };
}
