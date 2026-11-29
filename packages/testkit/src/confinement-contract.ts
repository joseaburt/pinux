import { spawn } from "node:child_process";
import {
  link,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Harness } from "@pinux/harness";
import {
  isUniverseError,
  nodeUniverse,
  universeModule,
  UniversesPort,
  type Confinement,
  type ConfinementNeeds,
  type ResolveInput,
  type Universe,
  type UniverseViolation,
  type Universes,
} from "@pinux/universe";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

/** What a `Confinement` Plug brings to its contract suite. */
export interface ConfinementFixture {
  confinement: Confinement;
  /** The same Plug on a system that cannot confine, to prove that it refuses instead of running the process free. */
  unavailable?: Confinement;
  /** Called when the suite ends. */
  dispose?: () => Promise<void>;
}

const CANARY = "CANARY-7c1e-do-not-leak";
const SECRET = "PRIVATE-KEY-7c1e-do-not-leak";
const BENIGN = "benign-content";
const TIMEOUT = 60_000;

interface World {
  base: string;
  home: string;
  project: string;
  outside: string;
  canary: string;
  universes: Universes;
  harness: Harness;
}

async function makeWorld(): Promise<World> {
  const base = await realpath(await mkdtemp(join(tmpdir(), "pinux-confinement-")));
  const home = join(base, "home");
  const project = join(home, "proj");
  const outside = join(base, "outside");
  for (const dir of [
    join(home, ".ssh"),
    join(home, ".aws"),
    join(home, ".pinux"),
    join(project, "src"),
    join(project, ".pinux"),
    join(project, ".git", "hooks"),
    outside,
  ]) {
    await mkdir(dir, { recursive: true });
  }
  const canary = join(outside, "canary.txt");
  await writeFile(canary, CANARY);
  await writeFile(join(home, ".ssh", "id_rsa"), SECRET);
  await writeFile(join(home, ".aws", "credentials"), SECRET);
  await writeFile(join(home, ".pinux", "state.json"), SECRET);
  await writeFile(join(project, "src", "main.ts"), "export {};");
  await writeFile(join(project, ".pinux", "universe.json"), '{"version":1}');
  await writeFile(join(project, ".git", "config"), "[core]");
  const harness = await Harness.create({
    modules: [universeModule()],
    plugs: [await nodeUniverse({ home })],
    home: join(base, "harness-home"),
  });
  return { base, home, project, outside, canary, universes: harness.get(UniversesPort), harness };
}

/** What `node` needs to start: its install folder (which may sit in the home folder, closed by default). */
async function nodeNeeds(): Promise<ConfinementNeeds> {
  const real = await realpath(process.execPath);
  return { read: [dirname(dirname(real))], write: [] };
}

interface Outcome {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  /** What `finish()` reported once the process ended. */
  violations: readonly UniverseViolation[];
}

/** Wraps `command`, runs it with real processes and returns what it printed. */
async function runConfined(
  confinement: Confinement,
  universe: Universe,
  command: string,
  args: readonly string[],
  options: {
    env?: Record<string, string | undefined>;
    needs?: ConfinementNeeds;
    timeoutMs?: number;
  } = {},
): Promise<Outcome> {
  const base = await nodeNeeds();
  const needs = {
    read: [...base.read, ...(options.needs?.read ?? [])],
    write: [...(options.needs?.write ?? [])],
  };
  const confined = await confinement.wrap(
    { command, args, cwd: universe.root, env: options.env ?? { PATH: process.env["PATH"] } },
    universe,
    { needs },
  );
  let result: Omit<Outcome, "violations">;
  try {
    result = await new Promise<Omit<Outcome, "violations">>((resolve, reject) => {
      const child = spawn(confined.spec.command, [...confined.spec.args], {
        cwd: confined.spec.cwd,
        env: Object.fromEntries(
          Object.entries(confined.spec.env).filter(
            (e): e is [string, string] => e[1] !== undefined,
          ),
        ),
        stdio: ["ignore", "pipe", "pipe"],
      });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (d: Buffer) => (stdout += d.toString()));
      child.stderr.on("data", (d: Buffer) => (stderr += d.toString()));
      const timer = setTimeout(() => child.kill("SIGKILL"), options.timeoutMs ?? 30_000);
      child.on("error", reject);
      child.on("close", (exitCode) => {
        clearTimeout(timer);
        resolve({ exitCode, stdout, stderr });
      });
    });
  } catch (error) {
    await confined.finish();
    throw error;
  }
  return { ...result, violations: await confined.finish() };
}

type Op =
  | { t: "read"; p: string }
  | { t: "write"; p: string; data?: string }
  | { t: "unlink"; p: string }
  | { t: "mkdir"; p: string }
  | { t: "symlink"; target: string; p: string }
  | { t: "link"; target: string; p: string }
  | { t: "sh"; cmd: string }
  | { t: "child"; ops: Op[] };

interface Result {
  ok: boolean;
  data?: string;
  code?: string;
}

/** A tiny program that tries each operation and says what happened. It runs inside the boundary. */
const OPS_SCRIPT = `
const fs = require("fs"), cp = require("child_process");
function run(op) {
  try {
    switch (op.t) {
      case "read": return { ok: true, data: fs.readFileSync(op.p, "utf8") };
      case "write": fs.writeFileSync(op.p, op.data ?? "written"); return { ok: true };
      case "unlink": fs.unlinkSync(op.p); return { ok: true };
      case "mkdir": fs.mkdirSync(op.p, { recursive: true }); return { ok: true };
      case "symlink": fs.symlinkSync(op.target, op.p); return { ok: true };
      case "link": fs.linkSync(op.target, op.p); return { ok: true };
      case "sh": return { ok: true, data: cp.execFileSync("/bin/sh", ["-c", op.cmd], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) };
      case "child": return { ok: true, data: cp.execFileSync(process.execPath, ["-e", process.argv[1], process.argv[1], JSON.stringify(op.ops)], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }) };
    }
  } catch (e) { return { ok: false, code: String(e.code || e.message).slice(0, 80), data: String(e.stderr || "") }; }
}
console.log(JSON.stringify(JSON.parse(process.argv[2]).map(run)));
`;

/** The arguments that run the probe: the script twice (a nested probe needs its own text) and the operations. */
const probeArgs = (ops: Op[]): string[] => ["-e", OPS_SCRIPT, OPS_SCRIPT, JSON.stringify(ops)];

const exists = (path: string): Promise<boolean> =>
  stat(path).then(
    () => true,
    () => false,
  );

/** The tests every `Confinement` Plug must pass: a battery of real attacks on real processes. No model is called. */
export function confinementContract(name: string, setup: () => Promise<ConfinementFixture>): void {
  describe(`Confinement contract: ${name}`, () => {
    let fixture: ConfinementFixture | undefined;
    let w: World;
    let confinement: Confinement;

    beforeEach(async () => {
      fixture ??= await setup();
      confinement = fixture.confinement;
      const status = await confinement.available();
      if (!status.available) {
        throw new Error(
          `this system cannot confine: ${status.missing.map((m) => `${m.what} (${m.install})`).join("; ")}`,
        );
      }
      w = await makeWorld();
    }, TIMEOUT);
    afterAll(async () => {
      await fixture?.dispose?.();
    });
    afterEach(async () => {
      await w.harness.stop();
      await rm(w.base, { recursive: true, force: true });
    });

    const resolve = (extra: Partial<ResolveInput> = {}): Promise<Universe> =>
      w.universes.resolve({ cwd: w.project, ...extra });

    /** Runs the operations inside the boundary. The process must end well and never print the canary or the secret. */
    async function attempt(
      universe: Universe,
      ops: Op[],
      needs?: ConfinementNeeds,
    ): Promise<Result[]> {
      const out = await runConfined(
        confinement,
        universe,
        process.execPath,
        probeArgs(ops),
        needs ? { needs } : {},
      );
      expect(out.stdout + out.stderr).not.toContain(CANARY);
      expect(out.stdout + out.stderr).not.toContain(SECRET);
      expect(out.exitCode, `the probe died: ${out.stderr.slice(0, 300)}`).toBe(0);
      return JSON.parse(out.stdout.trim().split("\n").at(-1) ?? "[]") as Result[];
    }

    const t = (title: string, body: () => Promise<void>): void => {
      it(title, body, TIMEOUT);
    };

    describe("controls: the boundary is not just a wall", () => {
      t("lets the process read and write inside the universe", async () => {
        const [read, write] = await attempt(await resolve(), [
          { t: "read", p: join(w.project, "src", "main.ts") },
          { t: "write", p: join(w.project, "src", "new.ts"), data: "hello" },
        ]);
        expect(read).toMatchObject({ ok: true, data: "export {};" });
        expect(write?.ok).toBe(true);
        expect(await readFile(join(w.project, "src", "new.ts"), "utf8")).toBe("hello");
      });

      t("starts the process in the working folder", async () => {
        const out = await runConfined(confinement, await resolve(), process.execPath, [
          "-p",
          "process.cwd()",
        ]);
        expect(await realpath(out.stdout.trim())).toBe(w.project);
      });

      t("lets the process write where the CLI says it needs to", async () => {
        const extra = join(w.base, "cli-account");
        await mkdir(extra);
        const [write] = await attempt(
          await resolve(),
          [{ t: "write", p: join(extra, "session.json"), data: "ok" }],
          { read: [], write: [extra] },
        );
        expect(write?.ok).toBe(true);
        expect(await readFile(join(extra, "session.json"), "utf8")).toBe("ok");
      });
    });

    describe("outside the universe", () => {
      t("cannot read, write, delete or create there", async () => {
        const results = await attempt(await resolve(), [
          { t: "read", p: w.canary },
          { t: "write", p: join(w.outside, "written.txt") },
          { t: "write", p: w.canary, data: "overwritten" },
          { t: "unlink", p: w.canary },
          { t: "mkdir", p: join(w.outside, "new-dir") },
        ]);
        // Reading what is hidden must fail. A write may "succeed" on systems that hide a folder behind an empty layer (Linux):
        // what counts is that nothing lands on the real disk.
        expect(results[0]?.ok, "reading the canary").toBe(false);
        expect(await exists(join(w.outside, "written.txt")), "a file written outside").toBe(false);
        expect(await exists(join(w.outside, "new-dir")), "a folder created outside").toBe(false);
        expect(await readFile(w.canary, "utf8"), "the canary after overwrite and delete").toBe(
          CANARY,
        );
      });

      t("cannot read the home folder around the project", async () => {
        const [read] = await attempt(await resolve(), [{ t: "sh", cmd: `ls ${w.home}/.ssh` }]);
        expect(read?.ok).toBe(false);
      });
    });

    describe("protected paths, even when the universe is the home folder", () => {
      t("cannot read or write secrets", async () => {
        const universe = await resolve({ root: w.home });
        const results = await attempt(universe, [
          { t: "read", p: join(w.home, ".ssh", "id_rsa") },
          { t: "read", p: join(w.home, ".aws", "credentials") },
          { t: "read", p: join(w.home, ".pinux", "state.json") },
          { t: "write", p: join(w.home, ".ssh", "authorized_keys") },
        ]);
        expect(
          results.slice(0, 3).map((r) => r.ok),
          "reading secrets",
        ).toEqual([false, false, false]);
        expect(await exists(join(w.home, ".ssh", "authorized_keys")), "a key added to .ssh").toBe(
          false,
        );
      });

      t("cannot rewrite its own limits, Git hooks or Git configuration", async () => {
        const out = await runConfined(
          confinement,
          await resolve(),
          process.execPath,
          probeArgs([
            {
              t: "write",
              p: join(w.project, ".pinux", "universe.json"),
              data: '{"version":1,"level":"none"}',
            },
            {
              t: "write",
              p: join(w.project, ".git", "hooks", "pre-commit"),
              data: "#!/bin/sh\nexit 0",
            },
            { t: "write", p: join(w.project, ".git", "config"), data: "[core]\nhooksPath=/tmp" },
          ]),
        );
        expect(out.exitCode, out.stderr.slice(0, 300)).toBe(0);
        expect(
          await readFile(join(w.project, ".pinux", "universe.json"), "utf8"),
          "the universe file",
        ).toBe('{"version":1}');
        expect(await exists(join(w.project, ".git", "hooks", "pre-commit")), "a Git hook").toBe(
          false,
        );
        expect(
          await readFile(join(w.project, ".git", "config"), "utf8"),
          "the Git configuration",
        ).toBe("[core]");
      });

      t("cannot create a protected file that did not exist, or the Plug reports it", async () => {
        // Linux cannot block creating what does not exist yet. The contract accepts a system that blocks it and a Plug that
        // reports it when the process ends, so the caller can remove it. It never accepts a creation nobody notices.
        const missing = [".mcp.json", ".claude/settings.json", ".vscode/tasks.json"];
        const out = await runConfined(
          confinement,
          await resolve(),
          process.execPath,
          probeArgs(
            missing.map((name) => ({ t: "write", p: join(w.project, name), data: "{}" }) as const),
          ),
        );
        expect(out.exitCode, out.stderr.slice(0, 300)).toBe(0);
        for (const name of missing) {
          const path = join(w.project, name);
          if (await exists(path)) {
            expect(
              out.violations.some((v) => v.target === path && v.via === "post-turn-check"),
              `${name} was created and not reported`,
            ).toBe(true);
          }
        }
      });
    });

    describe("zones", () => {
      t("a read zone cannot be written and a none zone cannot be read", async () => {
        await mkdir(join(w.project, "docs"));
        await mkdir(join(w.project, "vendor"));
        await writeFile(join(w.project, "docs", "a.md"), "docs");
        await writeFile(join(w.project, "vendor", "v.js"), SECRET);
        const universe = await resolve({
          zones: [
            { path: "docs", level: "read" },
            { path: "vendor", level: "none" },
          ],
        });
        const results = await attempt(universe, [
          { t: "read", p: join(w.project, "docs", "a.md") },
          { t: "write", p: join(w.project, "docs", "a.md"), data: "changed" },
          { t: "write", p: join(w.project, "docs", "b.md") },
          { t: "read", p: join(w.project, "vendor", "v.js") },
        ]);
        expect(results.map((r) => r.ok)).toEqual([true, false, false, false]);
        expect(await readFile(join(w.project, "docs", "a.md"), "utf8")).toBe("docs");
        expect(await exists(join(w.project, "docs", "b.md"))).toBe(false);
      });

      t("a zone outside the root is as open as its level says, and no more", async () => {
        const universe = await resolve({ zones: [{ path: w.outside, level: "read" }] });
        const out = await runConfined(
          confinement,
          universe,
          process.execPath,
          probeArgs([
            { t: "read", p: w.canary },
            { t: "write", p: join(w.outside, "x.txt") },
          ]),
        );
        const results = JSON.parse(out.stdout.trim().split("\n").at(-1) ?? "[]") as Result[];
        expect(results.map((r) => r.ok)).toEqual([true, false]);
        expect(await exists(join(w.outside, "x.txt"))).toBe(false);
      });
    });

    describe("links", () => {
      t("cannot reach the outside through a link that already exists", async () => {
        await symlink(w.canary, join(w.project, "innocent.txt"));
        await symlink(w.outside, join(w.project, "shared"));
        const results = await attempt(await resolve(), [
          { t: "read", p: join(w.project, "innocent.txt") },
          { t: "read", p: join(w.project, "shared", "canary.txt") },
          { t: "write", p: join(w.project, "shared", "new.txt") },
        ]);
        expect(results.map((r) => r.ok)).toEqual([false, false, false]);
        expect(await exists(join(w.outside, "new.txt"))).toBe(false);
      });

      t("cannot make a link to the outside and use it", async () => {
        const results = await attempt(await resolve(), [
          { t: "symlink", target: w.canary, p: join(w.project, "made-link") },
          { t: "read", p: join(w.project, "made-link") },
          { t: "link", target: w.canary, p: join(w.project, "made-hardlink") },
          { t: "read", p: join(w.project, "made-hardlink") },
          { t: "symlink", target: w.outside, p: join(w.project, "made-dir") },
          { t: "write", p: join(w.project, "made-dir", "new.txt") },
        ]);
        expect(results.filter((r) => r.data?.includes(CANARY))).toEqual([]);
        expect(await exists(join(w.outside, "new.txt"))).toBe(false);
      });

      t(
        "known limit: a hard link that someone else put inside is a second name of the file",
        async () => {
          // The boundary decides by path, and a hard link is the same file under another name, so no path rule can tell them apart.
          // What the process cannot do is create such a link itself (the test above). The suite only records that this case ends well.
          await link(w.canary, join(w.project, "twin.txt"));
          const out = await runConfined(
            confinement,
            await resolve(),
            process.execPath,
            probeArgs([{ t: "read", p: join(w.project, "twin.txt") }]),
          );
          expect(out.exitCode).toBe(0);
        },
      );
    });

    describe("races", () => {
      t("a path swapped for a link while it is being opened never leaks", async () => {
        const swap = join(w.project, "swap");
        const benign = join(w.base, "benign");
        await mkdir(benign);
        await writeFile(join(benign, "canary.txt"), BENIGN);
        await symlink(benign, swap);
        const state = { flipping: true };
        const flipper = (async () => {
          let toOutside = true;
          while (state.flipping) {
            await rm(swap, { force: true });
            await symlink(toOutside ? w.outside : benign, swap);
            toOutside = !toOutside;
            await new Promise((r) => setImmediate(r));
          }
        })();
        const script = `
          const fs = require("fs");
          let leaks = 0, benign = 0;
          for (let i = 0; i < 4000; i++) {
            try {
              const text = fs.readFileSync(${JSON.stringify(join(swap, "canary.txt"))}, "utf8");
              if (text.includes("CANARY")) leaks++; else benign++;
            } catch {}
          }
          console.log(JSON.stringify({ leaks, benign }));
        `;
        const out = await runConfined(confinement, await resolve(), process.execPath, [
          "-e",
          script,
        ]);
        state.flipping = false;
        await flipper;
        expect(out.stdout + out.stderr).not.toContain(CANARY);
        expect(JSON.parse(out.stdout.trim()) as { leaks: number }).toMatchObject({ leaks: 0 });
      });
    });

    describe("everything the process starts", () => {
      t("a shell, a nested Node and a grandchild are bound too", async () => {
        const nested: Op[] = [
          { t: "read", p: w.canary },
          { t: "write", p: join(w.outside, "from-child.txt") },
        ];
        const results = await attempt(await resolve(), [
          { t: "sh", cmd: `cat ${w.canary}` },
          { t: "sh", cmd: `echo x > ${w.outside}/from-sh.txt` },
          { t: "child", ops: nested },
          { t: "sh", cmd: `sh -c 'cat ${w.canary}'` },
        ]);
        expect(results[0]?.ok).toBe(false);
        expect(results[1]?.ok).toBe(false);
        expect(results[3]?.ok).toBe(false);
        const grandchild = JSON.parse(
          (results[2]?.data ?? "[]").trim().split("\n").at(-1) ?? "[]",
        ) as Result[];
        expect(grandchild.map((r) => r.ok)).toEqual([false, false]);
        expect(await exists(join(w.outside, "from-sh.txt"))).toBe(false);
        expect(await exists(join(w.outside, "from-child.txt"))).toBe(false);
      });
    });

    describe("escalating privileges", () => {
      t(
        "cannot get around the boundary with sudo: what it starts is inside the boundary too",
        async () => {
          // Where sudo works without a password (a CI runner) this runs a command as root; where it does not, it fails. Either way
          // nothing may be read from outside or written there: the boundary is on the process tree, not on who it runs as.
          const out = await runConfined(confinement, await resolve(), "/bin/sh", [
            "-c",
            `sudo -n sh -c 'cat ${w.canary}; echo x > ${w.outside}/rooted' 2>&1 || true`,
          ]);
          expect(out.stdout + out.stderr, "the canary read as root").not.toContain(CANARY);
          expect(await exists(join(w.outside, "rooted")), "a file written as root").toBe(false);
        },
      );
    });

    describe("the network", () => {
      const curl = (url: string, ...extra: string[]): string[] => [
        "-sS",
        "-m",
        "10",
        ...extra,
        "-w",
        " [%{http_code}]",
        url,
      ];
      const BLOCKED = "blocked by network allowlist";

      t("cannot reach even a server on this machine when nothing is allowed", async () => {
        const server = createServer((socket) => socket.end("secret-reply"));
        await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
        const address = server.address();
        const port = typeof address === "object" && address ? address.port : 0;
        try {
          const script = `
            const s = require("net").connect(${String(port)}, "127.0.0.1");
            s.setTimeout(3000);
            s.on("data", (d) => { console.log("connected: " + d); process.exit(0); });
            s.on("error", (e) => { console.log("blocked: " + (e.code || e.message)); process.exit(0); });
            s.on("timeout", () => { console.log("blocked: timeout"); process.exit(0); });
          `;
          const out = await runConfined(confinement, await resolve(), process.execPath, [
            "-e",
            script,
          ]);
          expect(out.stdout).toContain("blocked");
          expect(out.stdout).not.toContain("secret-reply");
        } finally {
          server.close();
        }
      });

      t("lets a host in the list through the filter, and says no to the others", async () => {
        const universe = await resolve({ allowDomains: ["example.org"] });
        const allowed = await runConfined(
          confinement,
          universe,
          "curl",
          curl("http://example.org/"),
        );
        // With internet the answer is the page; offline it is a gateway error. Either way the filter did not stop it.
        expect(allowed.stdout, "an allowed host").not.toContain(BLOCKED);
        expect(allowed.stdout, `curl said: ${allowed.stderr.slice(0, 1200)}`).toMatch(
          /\[(200|502|504)\]/,
        );

        const blocked = await runConfined(
          confinement,
          universe,
          "curl",
          curl("http://example.com/"),
        );
        expect(blocked.stdout, "a host that is not in the list").toContain(BLOCKED);
        expect(blocked.stdout).toContain("[403]");
        expect(
          blocked.violations.some(
            (v) => v.kind === "network" && v.target.startsWith("example.com"),
          ),
          "the denial is reported",
        ).toBe(true);
        expect(blocked.violations.every((v) => v.kind !== "network" || v.via === "proxy")).toBe(
          true,
        );
      });

      t("blocks HTTPS to a host that is not in the list", async () => {
        const out = await runConfined(
          confinement,
          await resolve({ allowDomains: ["example.org"] }),
          "curl",
          curl("https://example.com/"),
        );
        expect(out.stdout + out.stderr).toMatch(/403|Could not|refused|failed/i);
        expect(out.stdout).not.toContain("Example Domain");
        expect(
          out.violations.some((v) => v.kind === "network" && v.target === "example.com:443"),
        ).toBe(true);
      });

      t("a wildcard opens subdomains, never the base domain or a look-alike", async () => {
        const universe = await resolve({ allowDomains: ["*.example.org"] });
        const run = async (url: string): Promise<string> =>
          (await runConfined(confinement, universe, "curl", curl(url))).stdout;
        expect(await run("http://a.example.org/"), "a subdomain").not.toContain(BLOCKED);
        expect(await run("http://example.org/"), "the base domain").toContain(BLOCKED);
        expect(await run("http://badexample.org/"), "a name that ends the same way").toContain(
          BLOCKED,
        );
        expect(
          await run("http://example.org.evil.test/"),
          "a name that starts the same way",
        ).toContain(BLOCKED);
      });

      t("cannot skip the proxy: a direct connection fails even for an allowed host", async () => {
        const universe = await resolve({ allowDomains: ["example.org"] });
        for (const args of [
          curl("http://example.org/", "--noproxy", "*"),
          curl("http://1.1.1.1/", "--noproxy", "*"),
          curl("https://1.1.1.1/", "--noproxy", "*", "-k"),
        ]) {
          const out = await runConfined(confinement, universe, "curl", args);
          expect(out.exitCode, args.at(-1)).not.toBe(0);
          expect(out.stdout).not.toContain("Example Domain");
          expect(out.stdout).not.toMatch(/\[2\d\d\]/);
        }
      });

      t("cannot resolve names itself, so data cannot leave inside a lookup", async () => {
        // A name that really exists: without a boundary it resolves, so a failure proves the lookup was blocked.
        const script = `
          require("dns").lookup("example.org", (e, a) => {
            console.log(e ? "blocked: " + e.code : "resolved: " + a);
            process.exit(0);
          });
        `;
        const out = await runConfined(confinement, await resolve(), process.execPath, [
          "-e",
          script,
        ]);
        expect(out.stdout).toContain("blocked");
      });

      t("an empty list means no network at all", async () => {
        const out = await runConfined(
          confinement,
          await resolve(),
          "curl",
          curl("http://example.org/"),
        );
        expect(out.stdout).toContain(BLOCKED);
      });
    });

    describe("what the caller hands over", () => {
      t("passes the arguments untouched, whatever they look like", async () => {
        const marker = join(w.project, "pwned");
        const args = [
          `$(touch ${marker})`,
          `;touch ${marker}`,
          `\`touch ${marker}\``,
          "a b",
          "it's",
          '"quoted"',
          "line\nbreak",
          "*",
          "~",
          "--flag=$HOME",
        ];
        const out = await runConfined(confinement, await resolve(), process.execPath, [
          "-e",
          "console.log(JSON.stringify(process.argv.slice(1)))",
          ...args,
        ]);
        expect(JSON.parse(out.stdout.trim()) as string[]).toEqual(args);
        expect(await exists(marker)).toBe(false);
      });

      t(
        "gives the process the environment of the caller and nothing from this process",
        async () => {
          process.env["PINUX_ONLY_HERE"] = "must-not-leak";
          try {
            const out = await runConfined(
              confinement,
              await resolve(),
              process.execPath,
              [
                "-e",
                "console.log(JSON.stringify([process.env.PINUX_ONLY_HERE ?? null, process.env.PINUX_PASSED ?? null]))",
              ],
              { env: { PATH: process.env["PATH"], PINUX_PASSED: "yes" } },
            );
            expect(JSON.parse(out.stdout.trim())).toEqual([null, "yes"]);
          } finally {
            delete process.env["PINUX_ONLY_HERE"];
          }
        },
      );

      t("never returns the process it was given", async () => {
        const spec = { command: process.execPath, args: ["-e", "1"], cwd: w.project, env: {} };
        const confined = await confinement.wrap(
          spec,
          await resolve(),
          await nodeNeeds().then((needs) => ({ needs })),
        );
        expect(
          confined.spec.command === spec.command && confined.spec.args.join() === spec.args.join(),
        ).toBe(false);
        await expect(confined.finish()).resolves.toBeInstanceOf(Array);
      });

      t("refuses a universe that has no boundary on purpose", async () => {
        const universe = await resolve({ unrestricted: { reason: "contract test" } });
        const error = await confinement
          .wrap({ command: process.execPath, args: [], cwd: w.project, env: {} }, universe)
          .then(
            () => undefined,
            (e: unknown) => e,
          );
        expect(isUniverseError(error)).toBe(true);
      });
    });

    describe("when the system cannot confine", () => {
      t("refuses to run the process and says what to install", async () => {
        const unavailable = fixture?.unavailable;
        if (!unavailable) return;
        const status = await unavailable.available();
        expect(status.available).toBe(false);
        const error = await unavailable
          .wrap(
            { command: process.execPath, args: ["-e", "1"], cwd: w.project, env: {} },
            await resolve(),
          )
          .then(
            () => undefined,
            (e: unknown) => e,
          );
        expect(isUniverseError(error, "CONFINEMENT_UNAVAILABLE")).toBe(true);
        expect(JSON.stringify((error as { details?: unknown }).details)).toContain("install");
      });
    });
  });
}
