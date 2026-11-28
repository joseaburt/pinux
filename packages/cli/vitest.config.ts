import { mergeConfig } from "vitest/config";
import { sharedConfig } from "../../vitest.shared.js";

export default mergeConfig(sharedConfig, {
  // bin.ts and io.ts are the thin glue to the real process; the e2e tests exercise them in a child process.
  test: { coverage: { exclude: ["src/bin.ts", "src/io.ts"] } },
});
