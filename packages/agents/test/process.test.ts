import { chmod, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  findExecutable,
  installReadPaths,
  spawnConfined,
  spawnLines,
  withBinOnPath,
} from "../src/index.js";
import type { Confinement, Universe } from "@pinux/universe";

const roots: string[] = [];
const temp = async (): Promise<string> => {
  const dir = await mkdtemp(join(tmpdir(), "pinux-process-"));
  roots.push(dir);
  return dir;
};
afterAll(async () => {
  await Promise.all(roots.map((r) => rm(r, { recursive: true, force: true })));
});

const run = (script: string, extra: Partial<Parameters<typeof spawnLines>[0]> = {}) =>
  spawnLines({
    command: process.execPath,
    args: ["-e", script],
    cwd: tmpdir(),
    env: { PATH: process.env["PATH"] },
    ...extra,
  });
const read = async (lines: AsyncIterable<string>): Promise<string[]> => {
  const out: string[] = [];
  for await (const l of lines) out.push(l);
  return out;
};
const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe("spawnLines", () => {
  it("yields stdout line by line, including a last line without a newline", async () => {
    const { lines, exit } = run('process.stdout.write("one\\ntwo\\nthree")');
    expect(await read(lines)).toEqual(["one", "two", "three"]);
    expect(await exit).toEqual({ code: 0, signal: null, stderr: "" });
  });

  it("sends the input through stdin and keeps the end of stderr", async () => {
    const { lines, exit } = run(
      'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{console.log(s.toUpperCase());console.error("x".repeat(5000)+"END");process.exit(3)})',
      { input: "hello $(id) `x`" },
    );
    expect(await read(lines)).toEqual(["HELLO $(ID) `X`"]);
    const end = await exit;
    expect(end.code).toBe(3);
    expect(end.stderr.length).toBeLessThanOrEqual(2000);
    expect(end.stderr.endsWith("END")).toBe(true);
  });

  it("passes exactly the environment it is given, dropping undefined values", async () => {
    const { lines } = run("console.log(JSON.stringify([process.env.A, process.env.B ?? null]))", {
      env: { PATH: process.env["PATH"], A: "1", B: undefined },
    });
    expect(await read(lines)).toEqual(['["1",null]']);
  });

  it("runs in the given folder", async () => {
    const dir = await temp();
    const { lines } = run("console.log(process.cwd())", { cwd: dir });
    expect((await read(lines))[0]?.endsWith(dir.split("/").at(-1) ?? "")).toBe(true);
  });

  it("reports a program that does not exist instead of throwing", async () => {
    const { lines, exit } = spawnLines({
      command: "/definitely/not/here",
      args: [],
      cwd: tmpdir(),
      env: {},
    });
    expect(await read(lines)).toEqual([]);
    expect((await exit).spawnError).toMatch(/ENOENT/);
  });

  it("kills the whole process tree when the signal aborts", async () => {
    const dir = await temp();
    const pidFile = join(dir, "grandchild.pid");
    const controller = new AbortController();
    const { exit } = run(
      `const {spawn}=require("node:child_process");const c=spawn(process.execPath,["-e","setInterval(()=>{},1000)"],{stdio:"ignore"});require("node:fs").writeFileSync(${JSON.stringify(pidFile)},String(c.pid));setInterval(()=>{},1000)`,
      { signal: controller.signal, killAfterMs: 500 },
    );
    for (let i = 0; i < 100 && !(await readFile(pidFile, "utf8").catch(() => "")); i++)
      await new Promise((r) => setTimeout(r, 50));
    const grandchild = Number(await readFile(pidFile, "utf8"));
    expect(alive(grandchild)).toBe(true);
    controller.abort();
    const end = await exit;
    expect(end.signal).toBe("SIGTERM");
    for (let i = 0; i < 40 && alive(grandchild); i++) await new Promise((r) => setTimeout(r, 50));
    expect(alive(grandchild)).toBe(false);
  }, 20_000);

  it("escalates to SIGKILL when the process ignores SIGTERM", async () => {
    const controller = new AbortController();
    const stubborn = run(
      'process.on("SIGTERM",()=>{});console.log("up");setInterval(()=>{},1000)',
      { signal: controller.signal, killAfterMs: 200 },
    );
    for await (const line of stubborn.lines) {
      if (line === "up") controller.abort();
    }
    expect((await stubborn.exit).signal).toBe("SIGKILL");
  }, 20_000);

  it("handles a signal that is already aborted", async () => {
    const { exit } = run("setInterval(()=>{},1000)", { signal: AbortSignal.abort() });
    expect((await exit).signal).toBe("SIGTERM");
  }, 20_000);
});

describe("findExecutable", () => {
  it("uses the override when it is executable and refuses it when it is not", async () => {
    const dir = await temp();
    const bin = join(dir, "tool");
    await writeFile(bin, "#!/bin/sh\n");
    await chmod(bin, 0o755);
    expect(await findExecutable("tool", { override: bin })).toBe(bin);
    expect(await findExecutable("tool", { override: join(dir, "missing") })).toBeUndefined();
  });

  it("searches PATH, then the usual places of the user's home", async () => {
    const root = await temp();
    const home = join(root, "home");
    const viaPath = join(root, "bin");
    await mkdir(viaPath);
    await mkdir(join(home, ".local", "bin"), { recursive: true });
    await mkdir(join(home, ".nvm", "versions", "node", "v1", "bin"), { recursive: true });
    for (const [name, dir] of [
      ["a-tool", viaPath],
      ["b-tool", join(home, ".local", "bin")],
      ["c-tool", join(home, ".nvm", "versions", "node", "v1", "bin")],
    ] as const) {
      await writeFile(join(dir, name), "#!/bin/sh\n");
      await chmod(join(dir, name), 0o755);
    }
    const env = { PATH: viaPath };
    expect(await findExecutable("a-tool", { env, home })).toBe(join(viaPath, "a-tool"));
    expect(await findExecutable("b-tool", { env, home })).toBe(
      join(home, ".local", "bin", "b-tool"),
    );
    expect(await findExecutable("c-tool", { env, home })).toContain("v1");
    expect(await findExecutable("zzz-tool", { env, home })).toBeUndefined();
  });

  it("puts the program's folder first on PATH", () => {
    expect(withBinOnPath({ PATH: "/a:/b" }, "/x/y/tool")["PATH"]).toBe("/x/y:/a:/b");
    expect(withBinOnPath({}, "/x/y/tool")["PATH"]).toBe("/x/y");
  });
});

describe("spawnConfined", () => {
  const universe: Universe = {
    root: "/p",
    level: "read-write",
    zones: [],
    allowedDomains: [],
    protectedPaths: [],
  };

  it("runs the process as it is when there is no boundary, and reports nothing", async () => {
    const p = await spawnConfined(
      {
        command: process.execPath,
        args: ["-e", "console.log('hi')"],
        cwd: tmpdir(),
        env: { PATH: process.env["PATH"] },
      },
      undefined,
    );
    expect(await read(p.lines)).toEqual(["hi"]);
    await p.exit;
    expect(await p.violations()).toEqual([]);
  });

  it("starts what the boundary hands back, with the needs and the universe, and returns what it stopped", async () => {
    const seen: unknown[] = [];
    const confinement: Confinement = {
      id: "test",
      available: () => Promise.resolve({ available: true }),
      wrap: (spec, u, options) => {
        seen.push({
          command: spec.command,
          args: spec.args,
          universe: u.root,
          needs: options?.needs,
        });
        return Promise.resolve({
          // the "wrapped" process is a different program: it must be the one that runs
          spec: { ...spec, command: process.execPath, args: ["-e", "console.log('wrapped')"] },
          finish: () =>
            Promise.resolve([
              { kind: "network", target: "x.test:443", rule: "no", via: "proxy" } as const,
            ]),
        });
      },
    };
    const p = await spawnConfined(
      { command: "original", args: ["a b"], cwd: tmpdir(), env: { PATH: process.env["PATH"] } },
      { confinement, universe, needs: { read: ["/r"], write: ["/w"] } },
    );
    expect(await read(p.lines)).toEqual(["wrapped"]);
    await p.exit;
    expect(await p.violations()).toEqual([
      { kind: "network", target: "x.test:443", rule: "no", via: "proxy" },
    ]);
    expect(await p.violations()).toHaveLength(1);
    expect(seen).toEqual([
      {
        command: "original",
        args: ["a b"],
        universe: "/p",
        needs: { read: ["/r"], write: ["/w"] },
      },
    ]);
  });

  it("does not run anything when the boundary cannot be set up", async () => {
    const confinement: Confinement = {
      id: "broken",
      available: () => Promise.resolve({ available: true }),
      wrap: () => Promise.reject(new Error("cannot wrap")),
    };
    await expect(
      spawnConfined(
        { command: process.execPath, args: ["-e", "console.log('ran')"], cwd: tmpdir(), env: {} },
        { confinement, universe, needs: { read: [], write: [] } },
      ),
    ).rejects.toThrow("cannot wrap");
  });
});

describe("installReadPaths", () => {
  it("gives the Node prefix of an npm package, the folder of the link and the folder it points to", async () => {
    const root = await temp();
    const real = join(root, "node", "lib", "node_modules", "cli", "bin");
    await mkdir(real, { recursive: true });
    await writeFile(join(real, "cli.js"), "");
    await mkdir(join(root, "links"));
    await symlink(join(real, "cli.js"), join(root, "links", "cli"));
    const paths = await installReadPaths(join(root, "links", "cli"));
    expect(paths).toContain(join(await (await import("node:fs/promises")).realpath(root), "node"));
    expect(paths).toContain(join(root, "links"));
    expect(paths.length).toBe(new Set(paths).size);
  });

  it("gives the folder of a program that is not an npm package", async () => {
    const root = await temp();
    await writeFile(join(root, "tool"), "");
    expect(await installReadPaths(join(root, "tool"))).toContain(
      await (await import("node:fs/promises")).realpath(root),
    );
  });

  it("copes with a path that does not exist", async () => {
    expect(await installReadPaths("/no/such/program")).toEqual(["/no/such"]);
  });
});
