import { execFile } from "node:child_process";
import { join } from "node:path";
import { promisify } from "node:util";
import { createEventBus } from "@pinux/harness";
import { describe, expect, it } from "vitest";

declare module "@pinux/harness" {
  interface EventMap {
    "example.ping": { n: number };
  }
}

const run = promisify(execFile);
const examples = join(import.meta.dirname, "..");

describe("examples", () => {
  it("00-hello-module prints its greeting", async () => {
    const { stdout } = await run(
      "node",
      ["--disable-warning=ExperimentalWarning", "00-hello-module.ts"],
      {
        cwd: examples,
        env: { ...process.env, PINUX_HOME: join(examples, ".tmp-never-used") },
      },
    );
    expect(stdout).toBe("HELLO, ADA!\n");
  });

  it("lets a package add its own typed events by augmenting EventMap", () => {
    const bus = createEventBus();
    const seen: number[] = [];
    bus.on("example.ping", (payload) => seen.push(payload.n));
    bus.emit("example.ping", { n: 2 });
    expect(seen).toEqual([2]);
  });
});
