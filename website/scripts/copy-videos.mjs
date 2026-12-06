// Copies the rendered videos (../videos/<project>/renders/*.mp4) into public/videos/, so the docs can embed them.
// The renders are generated files and are not committed; a project that was not rendered is skipped.
import { copyFile, mkdir, readdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

const projects = join(import.meta.dirname, "..", "..", "videos");
const target = join(import.meta.dirname, "..", "public", "videos");
await mkdir(target, { recursive: true });

let copied = 0;
for (const project of existsSync(projects) ? await readdir(projects) : []) {
  const renders = join(projects, project, "renders");
  if (!existsSync(renders)) continue;
  for (const file of await readdir(renders)) {
    if (!file.endsWith(".mp4")) continue;
    await copyFile(join(renders, file), join(target, file));
    copied += 1;
  }
}
console.log(`videos: ${String(copied)} copied to public/videos`);
