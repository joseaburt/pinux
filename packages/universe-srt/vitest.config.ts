import { mergeConfig } from "vitest/config";
import { sharedConfig } from "../../vitest.shared.js";

/**
 * A job that cannot start the sandbox (Ubuntu 26.04) sets PINUX_ALLOW_NO_CONFINEMENT=1 and skips the contract, which is
 * most of the covered code. The threshold is enforced where the contract runs: macOS and Ubuntu 24.04.
 */
const skipsContract = process.env["PINUX_ALLOW_NO_CONFINEMENT"] === "1";

export default mergeConfig(
  sharedConfig,
  skipsContract
    ? { test: { coverage: { thresholds: { lines: 0, branches: 0, functions: 0, statements: 0 } } } }
    : {},
);
