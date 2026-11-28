// Child process for the concurrency test: records tokens on the account "fake-work" `times` times.
import { startChild } from "./child-harness.mjs";

const [home, , times] = process.argv.slice(2);
const { harness, accounts } = await startChild(home);
for (let i = 0; i < Number(times); i++)
  await accounts.recordTokenUsage("fake-work", "shared", { input: 1, output: 2 });
await harness.stop();
