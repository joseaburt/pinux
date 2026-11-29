import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { homedir, tmpdir } from "node:os";
import { SandboxManager } from "@anthropic-ai/sandbox-runtime";
import { bind, definePlug, type Plug } from "@pinux/harness";
import {
  ConfinementPort,
  UniverseError,
  type ConfinedSpawn,
  type Confinement,
  type ConfinementNeeds,
  type ConfinementStatus,
  type SpawnSpec,
  type Universe,
  type UniverseViolation,
} from "@pinux/universe";
import { commandLine, filesystemPolicy } from "./policy.js";
import { createdSince, snapshotMissing } from "./created.js";
import { violationsOf } from "./violations.js";

/** The id of this Plug. */
export const SRT = "srt";

/** What `checkDependencies` of Sandbox Runtime reports. */
interface DependencyReport {
  errors: readonly string[];
}

/** Options of the Sandbox Runtime Plug. */
export interface SrtConfinementOptions {
  /** The person's home folder, which is closed unless the universe opens it. Default: the user's. */
  home?: string;
  /** Only for tests: pretend the system cannot confine. */
  dependencyCheck?: () => DependencyReport;
  /**
   * Start a real, empty process inside the boundary once, to be sure it starts. Default: true.
   * The package check cannot see a kernel that refuses the namespaces (Ubuntu 26.04 does, even with both AppArmor
   * restrictions lifted), and a boundary that does not start must say so instead of failing every process later.
   */
  probe?: boolean;
}

/** The Plug, with `dispose` to stop the proxies when the harness stops. */
export interface SrtConfinement extends Confinement {
  dispose(): Promise<void>;
}

const NO_NEEDS: ConfinementNeeds = { read: [], write: [] };

/**
 * The folder of Sandbox Runtime itself. On Linux its `apply-seccomp` helper runs inside the boundary, so the boundary
 * must let it read its own files: when the project lives under a closed folder (a runner's /home), it would not start.
 */
function runtimeFolder(): string {
  return dirname(dirname(createRequire(import.meta.url).resolve("@anthropic-ai/sandbox-runtime")));
}

function installHint(error: string): string {
  if (/apparmor/i.test(error)) {
    return "sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0 (this lifts the restriction for every program until the next reboot)";
  }
  if (process.platform === "linux")
    return "sudo apt install bubblewrap socat ripgrep (or your package manager's equivalent)";
  return "see https://github.com/anthropic-experimental/sandbox-runtime";
}

/**
 * Enforces a universe with Sandbox Runtime: Seatbelt on macOS, bubblewrap on Linux.
 * The whole process is wrapped, so its built-in tools, hooks and MCP servers are inside the boundary too.
 * The network goes through a proxy that only lets the universe's domains out.
 */
export function createSrtConfinement(options: SrtConfinementOptions = {}): SrtConfinement {
  const home = options.home ?? homedir();
  let started: Promise<void> | undefined;

  const start = (): Promise<void> => {
    // One boundary per wrap: files go in each wrap's own config and domains are registered per wrap, so the shared
    // configuration is empty on purpose. An empty list of domains means "no network".
    started ??= SandboxManager.initialize(
      {
        filesystem: { denyRead: [], allowWrite: [], denyWrite: [] },
        network: { allowedDomains: [], deniedDomains: [] },
      },
      undefined,
      true,
    );
    return started;
  };

  const dependencies = (): ConfinementStatus => {
    if (!["darwin", "linux"].includes(process.platform) || !SandboxManager.isSupportedPlatform()) {
      return {
        available: false,
        missing: [
          {
            what: `this system (${process.platform}) is not supported`,
            install: "use macOS or Linux (on Windows, WSL2), or run with no boundary on purpose",
          },
        ],
      };
    }
    const report: DependencyReport =
      options.dependencyCheck?.() ?? SandboxManager.checkDependencies();
    if (report.errors.length === 0) return { available: true };
    return {
      available: false,
      missing: report.errors.map((what) => ({ what, install: installHint(what) })),
    };
  };

  /** Runs an empty command inside a boundary and says what the system answered when it could not. */
  const probeOnce = async (): Promise<ConfinementStatus> => {
    await start();
    const id = randomBytes(16).toString("base64url");
    SandboxManager.registerCommandNetworkLists(id, { allowedDomains: [] });
    try {
      const { argv } = await SandboxManager.wrapWithSandboxArgv(
        commandLine(":", []),
        "/bin/sh",
        {
          filesystem: {
            allowRead: [runtimeFolder()],
            denyRead: [],
            allowWrite: [],
            denyWrite: [],
          },
        },
        undefined,
        tmpdir(),
        { commandId: id },
      );
      const [command, ...args] = argv;
      if (command === undefined) throw new Error("the sandbox returned no command");
      const { code, stderr } = await new Promise<{ code: number | null; stderr: string }>(
        (resolve, reject) => {
          const child = spawn(command, args, {
            cwd: tmpdir(),
            stdio: ["ignore", "ignore", "pipe"],
          });
          let text = "";
          child.stderr.on("data", (d: Buffer) => (text += d.toString()));
          child.on("error", reject);
          child.on("close", (exit) => {
            resolve({ code: exit, stderr: text });
          });
        },
      );
      if (code === 0) return { available: true };
      const said = stderr.trim().split("\n").at(-1) ?? "";
      return {
        available: false,
        missing: [
          {
            what: `the sandbox does not start on this system${said ? ` (${said.slice(0, 200)})` : ""}`,
            install: installHint(said),
          },
        ],
      };
    } catch (error) {
      return {
        available: false,
        missing: [
          {
            what: `the sandbox does not start on this system (${(error as Error).message.slice(0, 200)})`,
            install: installHint(""),
          },
        ],
      };
    } finally {
      SandboxManager.unregisterCommandNetworkLists(id);
    }
  };

  let probed: Promise<ConfinementStatus> | undefined;
  const status = (): Promise<ConfinementStatus> => {
    const deps = dependencies();
    if (!deps.available || options.probe === false) return Promise.resolve(deps);
    probed ??= probeOnce();
    return probed;
  };

  return {
    id: SRT,
    available: status,

    async wrap(
      spec: SpawnSpec,
      universe: Universe,
      wrapOptions: { needs?: ConfinementNeeds } = {},
    ): Promise<ConfinedSpawn> {
      if (universe.unrestricted) {
        throw new UniverseError(
          "UNIVERSE_CONFIG_INVALID",
          "this universe has no boundary on purpose, so there is nothing to wrap",
        );
      }
      const current = await status();
      if (!current.available) {
        const list = current.missing.map((m) => `${m.what}: ${m.install}`).join("; ");
        throw new UniverseError("CONFINEMENT_UNAVAILABLE", `cannot enforce the universe: ${list}`, {
          details: { missing: current.missing },
        });
      }
      await start();
      // Unguessable: the proxy decides which domains a process may call from this id.
      const id = randomBytes(16).toString("base64url");
      const missing = await snapshotMissing(universe);
      const needs = wrapOptions.needs ?? NO_NEEDS;
      // On Linux the proxy is reached through sockets that live in the temporary folder, which the boundary hides.
      const sockets = [
        SandboxManager.getLinuxHttpSocketPath(),
        SandboxManager.getLinuxSocksSocketPath(),
      ].filter((path): path is string => path !== undefined);
      const policy = filesystemPolicy(
        universe,
        { ...needs, read: [...needs.read, runtimeFolder(), ...sockets] },
        {
          home,
          platform: process.platform,
        },
      );
      SandboxManager.registerCommandNetworkLists(id, {
        allowedDomains: universe.allowedDomains.map((d) => d.pattern),
      });
      let argv: string[];
      try {
        // `/bin/sh` and not the user's shell: no startup file of the person runs inside the boundary.
        ({ argv } = await SandboxManager.wrapWithSandboxArgv(
          commandLine(spec.command, spec.args),
          "/bin/sh",
          { filesystem: policy },
          undefined,
          spec.cwd,
          { commandId: id },
        ));
      } catch (error) {
        SandboxManager.unregisterCommandNetworkLists(id);
        throw error;
      }
      const [command, ...args] = argv;
      if (command === undefined) {
        SandboxManager.unregisterCommandNetworkLists(id);
        throw new UniverseError("CONFINEMENT_UNAVAILABLE", "the sandbox returned no command");
      }
      // The environment is the caller's. The one Sandbox Runtime hands back is this process's own, and must not leak in.
      return {
        spec: { command, args, cwd: spec.cwd, env: spec.env },
        async finish(): Promise<readonly UniverseViolation[]> {
          SandboxManager.unregisterCommandNetworkLists(id);
          return [
            ...violationsOf(SandboxManager.getSandboxViolationStore(), id),
            ...(await createdSince(missing)),
          ];
        },
      };
    },

    async dispose(): Promise<void> {
      if (!started) return;
      started = undefined;
      await SandboxManager.reset();
    },
  };
}

/**
 * The Plug: puts Sandbox Runtime behind the `Confinement` Port. Add it next to `nodeUniverse()` and the Agents module runs every
 * session inside its universe. The proxy it starts stops when the process ends.
 */
export function universeSrt(options: SrtConfinementOptions = {}): Plug {
  return definePlug({
    name: SRT,
    provides: [bind(ConfinementPort, createSrtConfinement(options))],
  });
}
