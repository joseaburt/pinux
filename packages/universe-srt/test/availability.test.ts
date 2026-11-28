import { describe, expect, it } from "vitest";
import { isUniverseError } from "@pinux/universe";
import { createSrtConfinement } from "../src/index.js";

describe("available", () => {
  it("says what is missing and how to fix it, and wrap refuses", async () => {
    const broken = createSrtConfinement({
      dependencyCheck: () => ({
        errors: ["Ubuntu's AppArmor restriction on user namespaces stops bubblewrap"],
      }),
    });
    const status = await broken.available();
    expect(status.available).toBe(false);
    if (!status.available) {
      expect(status.missing[0]?.install).toContain(
        "kernel.apparmor_restrict_unprivileged_userns=0",
      );
      expect(status.missing[0]?.install).toContain("every program");
    }
    const error = await broken
      .wrap(
        { command: "/bin/echo", args: ["hi"], cwd: "/tmp", env: {} },
        { root: "/tmp", level: "read-write", zones: [], allowedDomains: [], protectedPaths: [] },
      )
      .then(
        () => undefined,
        (e: unknown) => e,
      );
    expect(isUniverseError(error, "CONFINEMENT_UNAVAILABLE")).toBe(true);
    await broken.dispose();
  });

  it("suggests the packages when a dependency is simply missing", async () => {
    const status = await createSrtConfinement({
      dependencyCheck: () => ({ errors: ["socat not found"] }),
    }).available();
    expect(status.available).toBe(false);
    if (!status.available && process.platform === "linux") {
      expect(status.missing[0]?.install).toContain("apt install bubblewrap socat ripgrep");
    }
  });

  it("starts a real empty process in the boundary before saying yes", async () => {
    const confinement = createSrtConfinement();
    const status = await confinement.available();
    if (process.env["PINUX_ALLOW_NO_CONFINEMENT"] === "1" && !status.available) return;
    expect(status).toEqual({ available: true });
    await confinement.dispose();
  });

  it("is available on a system with everything", async () => {
    const status = await createSrtConfinement({
      dependencyCheck: () => ({ errors: [] }),
      probe: false,
    }).available();
    expect(status.available).toBe(["darwin", "linux"].includes(process.platform));
  });
});

describe("on an unsupported system", () => {
  it("says so instead of pretending", async () => {
    const original = Object.getOwnPropertyDescriptor(process, "platform");
    Object.defineProperty(process, "platform", { value: "win32" });
    try {
      const status = await createSrtConfinement().available();
      expect(status.available).toBe(false);
      if (!status.available) expect(status.missing[0]?.what).toContain("win32");
    } finally {
      if (original) Object.defineProperty(process, "platform", original);
    }
  });
});

describe("wrap", () => {
  it("fails closed when the command cannot be quoted, and leaves nothing registered", async () => {
    const confinement = createSrtConfinement({ probe: false });
    const error = await confinement
      .wrap(
        { command: "/bin/echo", args: ["a\0b"], cwd: "/tmp", env: {} },
        { root: "/tmp", level: "read-write", zones: [], allowedDomains: [], protectedPaths: [] },
      )
      .then(
        () => undefined,
        (e: unknown) => e,
      );
    expect((error as Error).message).toContain("NUL");
    await confinement.dispose();
    await confinement.dispose();
  });
});
