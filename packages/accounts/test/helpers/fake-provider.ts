import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bind, definePlug, Harness } from "@pinux/harness";
import { accountsModule, AccountProviderPort, AccountsPort } from "../../src/index.js";
import type { AccountIdentity, AccountProvider } from "../../src/index.js";

/** A provider whose "signed in" state is a file called `session` in the folder. Real files, no mocks of the registry. */
export function fakeProvider(id = "fake", userHome = "/nonexistent-home"): AccountProvider {
  const identityOf = async (dir: string): Promise<AccountIdentity | undefined> => {
    try {
      const { readFile } = await import("node:fs/promises");
      return { email: (await readFile(join(dir, "session"), "utf8")).trim() };
    } catch {
      return undefined;
    }
  };
  return {
    id,
    defaultConfigDir: () => join(userHome, `.${id}`),
    isConfigDir: async (dir) =>
      (await import("node:fs/promises")).stat(join(dir, "marker")).then(
        () => true,
        () => false,
      ),
    identity: identityOf,
    isLoggedIn: async (dir) => (await identityOf(dir)) !== undefined,
    loginCommand: (dir) => ({ command: id, args: ["login"], env: { FAKE_DIR: dir } }),
    processEnv: (dir, base = {}) => ({ env: { ...base, FAKE_DIR: dir }, removed: [] }),
    discover: () => Promise.resolve([]),
  };
}

export async function tempDir(prefix = "pinux-accounts-"): Promise<string> {
  return mkdtemp(join(tmpdir(), prefix));
}

/** A folder the fake provider accepts, optionally signed in as `email`. */
export async function makeAccountDir(root: string, name: string, email?: string): Promise<string> {
  const dir = join(root, name);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "marker"), "");
  if (email) await writeFile(join(dir, "session"), email);
  return dir;
}

export async function startHarness(home: string, providers: AccountProvider[] = [fakeProvider()]) {
  const plugs = providers.map((p) =>
    definePlug({ name: p.id, provides: [bind(AccountProviderPort, p)] }),
  );
  const harness = await Harness.create({ home, modules: [accountsModule()], plugs });
  return { harness, accounts: harness.get(AccountsPort) };
}
