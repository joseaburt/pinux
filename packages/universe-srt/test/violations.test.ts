import { describe, expect, it } from "vitest";
import type { SandboxViolationStore } from "@anthropic-ai/sandbox-runtime";
import { violationsOf } from "../src/index.js";

const storeWith = (...lines: string[]): SandboxViolationStore =>
  ({
    getViolationsForCommand: () => lines.map((line) => ({ line, timestamp: new Date() })),
  }) as unknown as SandboxViolationStore;

describe("violationsOf", () => {
  it("reads a network denial from the proxy", () => {
    expect(
      violationsOf(
        storeWith("deny network-outbound example.com:443 (host is not on the allow list)"),
        "id",
      ),
    ).toEqual([
      {
        kind: "network",
        target: "example.com:443",
        rule: "host is not on the allow list",
        via: "proxy",
      },
    ]);
  });

  it("reads a network denial with no reason", () => {
    expect(violationsOf(storeWith("deny network-outbound a.test:80"), "id")).toEqual([
      { kind: "network", target: "a.test:80", rule: "host is not on the allow list", via: "proxy" },
    ]);
  });

  it("reads file denials from the macOS log", () => {
    expect(
      violationsOf(
        storeWith(
          "bash(31425) deny(1) file-read-data /private/tmp/x/canary.txt",
          "cat(9) deny(1) file-write-create /tmp/y",
        ),
        "id",
      ),
    ).toEqual([
      {
        kind: "file",
        access: "read",
        target: "/private/tmp/x/canary.txt",
        rule: "outside what the universe allows",
        via: "os",
      },
      {
        kind: "file",
        access: "write",
        target: "/tmp/y",
        rule: "outside what the universe allows",
        via: "os",
      },
    ]);
  });

  it("reports a target once and leaves out what macOS reads for every process", () => {
    expect(
      violationsOf(
        storeWith(
          "deny network-outbound a.test:80",
          "deny network-outbound a.test:80",
          "x(1) deny(1) file-read-data /Users/ana/.CFUserTextEncoding",
        ),
        "id",
      ),
    ).toHaveLength(1);
  });

  it("leaves out the noise of the log", () => {
    expect(
      violationsOf(
        storeWith("bash(31425) deny(1) sysctl-read kern.iossupportversion", "anything else"),
        "id",
      ),
    ).toEqual([]);
  });
});
