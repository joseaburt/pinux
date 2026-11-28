// Child process for the pool concurrency test: acquires `times` accounts and prints their ids as JSON.
import { startChild } from "./child-harness.mjs";

const [home, times] = process.argv.slice(2);
const { harness, pool } = await startChild(home);
const ids = [];
for (let i = 0; i < Number(times); i++)
  ids.push((await pool.acquire({ provider: "fake" }))?.accountId ?? null);
await harness.stop();
console.log(JSON.stringify(ids));
