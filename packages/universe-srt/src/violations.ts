import type { SandboxViolationStore } from "@anthropic-ai/sandbox-runtime";
import type { UniverseViolation } from "@pinux/universe";

/** Reads that macOS makes for every process, whatever it does. Reporting them would bury what matters. */
const NOISE = [/\/\.CFUserTextEncoding$/];

/**
 * What the boundary recorded for one wrapped process, in the harness's words.
 * Network denials come from the proxy and are reliable. File denials are read from the macOS log when it noticed them:
 * the error the process itself got (`Operation not permitted`) is the dependable signal for files.
 */
export function violationsOf(store: SandboxViolationStore, commandId: string): UniverseViolation[] {
  const found: UniverseViolation[] = [];
  const seen = new Set<string>();
  const add = (violation: UniverseViolation): void => {
    const key = `${violation.kind}|${violation.access ?? ""}|${violation.target}`;
    if (seen.has(key) || NOISE.some((pattern) => pattern.test(violation.target))) return;
    seen.add(key);
    found.push(violation);
  };
  for (const event of store.getViolationsForCommand(commandId)) {
    const line = event.line.trim();
    const network = /^deny network-outbound (\S+)(?: \((.*)\))?$/.exec(line);
    if (network?.[1]) {
      add({
        kind: "network",
        target: network[1],
        rule: network[2] ?? "host is not on the allow list",
        via: "proxy",
      });
      continue;
    }
    const file = /deny\(\d+\) file-(read|write)\S* (\/.*)$/.exec(line);
    if (file?.[1] && file[2]) {
      add({
        kind: "file",
        access: file[1] === "read" ? "read" : "write",
        target: file[2],
        rule: "outside what the universe allows",
        via: "os",
      });
    }
  }
  return found;
}
