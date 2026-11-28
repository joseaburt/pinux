import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { accountProviderContract } from "@pinux/testkit";
import { afterAll, describe, expect, it } from "vitest";
import { codex, createCodexAccountProvider } from "../src/index.js";

const SENTINEL = "SENTINEL-codex-never-leaks";
const homes: string[] = [];
afterAll(async () => {
  await Promise.all(
    homes.map(async (h) => {
      await rm(h, { recursive: true, force: true });
    }),
  );
});

async function fakeHome() {
  const home = await mkdtemp(join(tmpdir(), "pinux-codex-"));
  homes.push(home);
  const work = join(home, ".codex-work");
  await mkdir(join(work, "sessions"), { recursive: true });
  await writeFile(
    join(work, "auth.json"),
    JSON.stringify({ tokens: { access_token: SENTINEL, refresh_token: SENTINEL } }),
  );
  // The file must never be opened: with no permissions, any read would fail.
  await chmod(join(work, "auth.json"), 0o000);
  const fresh = join(home, ".codex-new");
  await mkdir(join(fresh, "sessions"), { recursive: true });
  await mkdir(join(home, "unrelated"));
  await mkdir(join(home, ".codex-empty"));
  return { home, work, fresh, provider: createCodexAccountProvider({ home }) };
}

accountProviderContract("codex", async () => {
  const f = await fakeHome();
  return {
    provider: f.provider,
    loggedInDir: f.work,
    loggedOutDir: f.fresh,
    unrelatedDir: join(f.home, "unrelated"),
    missingDir: join(f.home, "missing"),
    discoverable: [f.work, f.fresh],
    configEnvVar: "CODEX_HOME",
    sentinel: SENTINEL,
  };
});

describe("codex plug", () => {
  it("detects the session by the existence of auth.json, without opening it", async () => {
    const f = await fakeHome();
    expect(await f.provider.isLoggedIn(f.work)).toBe(true);
    expect(await f.provider.identity(f.work)).toEqual({ note: "Codex session detected" });
  });

  it("discovers only folders with sessions", async () => {
    const f = await fakeHome();
    const found = (await f.provider.discover()).map((d) => d.configDir.replace(f.home, "~"));
    expect(found).toEqual(["~/.codex-new", "~/.codex-work"]);
  });

  it("accepts a folder with only a config.toml", async () => {
    const f = await fakeHome();
    const dir = join(f.home, "custom");
    await mkdir(dir);
    await writeFile(join(dir, "config.toml"), "");
    expect(await f.provider.isConfigDir(dir)).toBe(true);
  });

  it("signs in with `codex login` and a clean environment", async () => {
    const f = await fakeHome();
    const login = f.provider.loginCommand(f.fresh, { HOME: "/h", CODEX_API_KEY: SENTINEL });
    expect(login).toEqual({
      command: "codex",
      args: ["login"],
      env: { HOME: "/h", CODEX_HOME: f.fresh },
    });
  });

  it("uses process.env when no base environment is given", async () => {
    const f = await fakeHome();
    expect(f.provider.processEnv(f.fresh).env["CODEX_HOME"]).toBe(f.fresh);
  });

  it("is a Plug named codex", () => {
    expect(codex({ home: "/h" }).name).toBe("codex");
    expect(codex().provides).toHaveLength(4);
  });
});
