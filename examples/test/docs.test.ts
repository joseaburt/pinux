import { readdir, readFile } from "node:fs/promises";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// The documentation site shows whole example files. A block titled `examples/<file>.ts` must be that file, byte for byte,
// so the site never shows code that CI does not run.
const root = join(import.meta.dirname, "..", "..");
const docs = join(root, "docs");
const fence = /^```ts title="(examples\/[\w.-]+\.ts)"[^\n]*\n([\s\S]*?)\n```$/gm;

async function pages(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((entry) => entry.isFile() && /\.mdx?$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
}

const blocks: { page: string; file: string; code: string }[] = [];
for (const page of await pages(docs)) {
  for (const match of (await readFile(page, "utf8")).matchAll(fence)) {
    blocks.push({ page: relative(root, page), file: match[1] ?? "", code: match[2] ?? "" });
  }
}

describe("examples shown in the docs site", () => {
  it("finds at least one", () => {
    expect(blocks.length).toBeGreaterThan(0);
  });

  it.each(blocks)("$page shows $file as it is", async ({ file, code }) => {
    const source = await readFile(join(root, file), "utf8");
    expect(code).toBe(source.replace(/\n$/, ""));
  });
});
