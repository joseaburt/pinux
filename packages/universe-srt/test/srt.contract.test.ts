import { confinementContract } from "@pinux/testkit";
import { describe, expect, it } from "vitest";
import { createSrtConfinement } from "../src/index.js";

/**
 * Some systems cannot run the sandbox at all (Ubuntu 26.04 refuses the namespaces even with both AppArmor restrictions lifted).
 * A job that knows it runs on one of them sets PINUX_ALLOW_NO_CONFINEMENT=1: the contract is then skipped, loudly. Every other
 * system must pass it, and `available()` must say why when it cannot.
 */
const confinement = createSrtConfinement();
const status = await confinement.available();
const skip = !status.available && process.env["PINUX_ALLOW_NO_CONFINEMENT"] === "1";

if (skip) {
  describe("Confinement contract: Sandbox Runtime (SKIPPED on this system)", () => {
    it("says why the sandbox cannot start", () => {
      expect(status.available).toBe(false);
      if ("missing" in status)
        console.warn(
          `confinement contract skipped: ${status.missing.map((m) => m.what).join("; ")}`,
        );
    });
  });
} else {
  confinementContract("Sandbox Runtime", () =>
    Promise.resolve({
      confinement,
      unavailable: createSrtConfinement({
        dependencyCheck: () => ({ errors: ["bubblewrap (bwrap) not installed"] }),
      }),
      dispose: () => confinement.dispose(),
    }),
  );
}
