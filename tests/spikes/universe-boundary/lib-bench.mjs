import { SandboxManager } from "@anthropic-ai/sandbox-runtime";
import { spawnSync } from "node:child_process";
import { performance } from "node:perf_hooks";
const B = "/tmp/universe-spike";
const cfg = {
  filesystem: { denyRead: [B + "/outside"], allowWrite: [B + "/project"], denyWrite: [] },
  network: { allowedDomains: [], deniedDomains: [] },
};
let t = performance.now();
await SandboxManager.initialize(cfg);
const init = performance.now() - t;
const times = [];
for (let i = 0; i < 10; i++) {
  t = performance.now();
  const cmd = await SandboxManager.wrapWithSandbox("/usr/bin/true");
  spawnSync(cmd, { shell: true });
  times.push(performance.now() - t);
}
const raw = [];
for (let i = 0; i < 10; i++) {
  t = performance.now();
  spawnSync("/usr/bin/true", { shell: true });
  raw.push(performance.now() - t);
}
const med = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return ((s[4] + s[5]) / 2).toFixed(1);
};
const cmd = await SandboxManager.wrapWithSandbox(`cat ${B}/outside/canary.txt`);
const r = spawnSync(cmd, { shell: true, encoding: "utf8" });
console.log(
  JSON.stringify({
    initMs: init.toFixed(0),
    wrappedMedianMs: med(times),
    unwrappedMedianMs: med(raw),
    canaryBlocked: !r.stdout.includes("CANARY"),
    stderr: r.stderr.trim().split("\n")[0],
  }),
);
const ann = SandboxManager.annotateStderrWithSandboxFailures?.(
  `cat ${B}/outside/canary.txt`,
  r.stderr,
);
console.log("annotated:", (ann ?? "").split("\n").slice(-3).join(" | "));
await SandboxManager.reset?.();
