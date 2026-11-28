import { SandboxManager } from "@anthropic-ai/sandbox-runtime";
import { spawnSync } from "node:child_process";
const B = "/tmp/universe-spike";
await SandboxManager.initialize(
  {
    filesystem: { denyRead: [B + "/outside"], allowWrite: [B + "/project"], denyWrite: [] },
    network: { allowedDomains: [], deniedDomains: [] },
  },
  undefined,
  true,
);
const id = "turn-1";
const argv = await SandboxManager.wrapWithSandboxArgv(
  `cat ${B}/outside/canary.txt; curl -sS -m 5 https://example.com -o /dev/null`,
  undefined,
  undefined,
  undefined,
  B + "/project",
  { commandId: id },
);
const r = spawnSync(
  argv.argv?.[0] ?? argv.file ?? argv[0],
  argv.argv?.slice(1) ?? argv.args ?? [],
  { encoding: "utf8", env: { ...process.env, ...(argv.env ?? {}) } },
);
console.log("exit", r.status, (r.stderr || "").split("\n")[0]);
await new Promise((r) => setTimeout(r, 6000));
const v =
  SandboxManager.getSandboxViolationStore().getViolations?.() ??
  SandboxManager.getViolationsForCommand?.(id) ??
  [];
console.log(
  "violations",
  v.length,
  v.map((x) => x.line.replace(/\/Users\/[^/ ]+/g, "~").slice(0, 140)),
);
await SandboxManager.reset?.();
