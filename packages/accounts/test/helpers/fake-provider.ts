import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bind, definePlug, Harness, type Plug } from "@pinux/harness";
import {
  accountsModule,
  AccountProviderPort,
  AccountsPort,
  UsageReaderPort,
} from "../../src/index.js";
import type { AccountIdentity, AccountProvider, UsageReader } from "../../src/index.js";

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

/**
 * A reader whose reading is the JSON in `usage.json` inside the folder (`{ fetchedAt, fiveHour, sevenDay }`), and whose
 * sessions are the `*.session` files.
 */
export function fakeReader(id = "fake"): UsageReader {
  return {
    id,
    async read(dir) {
      try {
        const { readFile } = await import("node:fs/promises");
        return {
          status: "ok",
          ...(JSON.parse(await readFile(join(dir, "usage.json"), "utf8")) as object),
        } as never;
      } catch {
        return { status: "unavailable", reason: "No usage.json in this folder." };
      }
    },
    async activity(dir) {
      const { readdir } = await import("node:fs/promises");
      const sessions = (await readdir(dir).catch(() => [] as string[])).filter((n) =>
        n.endsWith(".session"),
      );
      return {
        sessions: sessions.length,
        lastActivityAt: sessions.length ? "2026-01-01T00:00:00.000Z" : null,
      };
    },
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

export async function startHarness(
  home: string,
  providers: AccountProvider[] = [fakeProvider()],
  options: { now?: () => Date; plugs?: Plug[] } = {},
) {
  const plugs = providers.map((p) =>
    definePlug({
      name: p.id,
      provides: [bind(AccountProviderPort, p), bind(UsageReaderPort, fakeReader(p.id))],
    }),
  );
  const { plugs: extra = [], ...moduleOptions } = options;
  const harness = await Harness.create({
    home,
    modules: [accountsModule(moduleOptions)],
    plugs: [...plugs, ...extra],
  });
  return { harness, accounts: harness.get(AccountsPort) };
}
