// Checks every internal link and anchor of the built site (out/), as a reader would follow it.
// Run after `next build`: node scripts/check-links.mjs
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";

const out = join(import.meta.dirname, "..", "out");
const base = process.env.PAGES_BASE_PATH ?? "";

const files = (await readdir(out, { recursive: true })).filter((file) => file.endsWith(".html"));
const html = new Map(
  await Promise.all(files.map(async (file) => [file, await readFile(join(out, file), "utf8")])),
);

/** The built file a site path lands on, or undefined. */
function target(path) {
  const clean = path.replace(/\/$/, "") || "/";
  const candidates =
    clean === "/"
      ? ["index.html"]
      : [`${clean.slice(1)}.html`, `${clean.slice(1)}/index.html`, clean.slice(1)];
  return candidates.find((candidate) => existsSync(join(out, candidate)));
}

const broken = [];
for (const [file, text] of html) {
  for (const [, href] of text.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)) {
    if (!href.startsWith("/") || href.startsWith("//")) continue;
    const [pathWithBase, anchor] = href.split("#");
    if (!pathWithBase.startsWith(base)) {
      broken.push(`${file}: ${href} (outside ${base || "/"})`);
      continue;
    }
    const path = pathWithBase.slice(base.length) || "/";
    const found = target(path);
    if (!found) broken.push(`${file}: ${href}`);
    else if (anchor && found.endsWith(".html") && !html.get(found)?.includes(`id="${anchor}"`))
      broken.push(`${file}: ${href} (no #${anchor} in ${found})`);
  }
}

const pages = relative(process.cwd(), out);
if (broken.length > 0) {
  console.error(
    `${String(broken.length)} broken link(s) in ${pages}:\n${[...new Set(broken)].join("\n")}`,
  );
  process.exit(1);
}
console.log(`No broken links in ${String(html.size)} pages of ${pages}.`);
