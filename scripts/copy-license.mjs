// Runs as `prepack` in every published package: the LICENSE of the repo travels inside each tarball.
import { copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

await copyFile(fileURLToPath(new URL("../LICENSE", import.meta.url)), "LICENSE");
