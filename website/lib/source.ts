import { llms, loader } from "fumadocs-core/source";
import { lucideIconsPlugin } from "fumadocs-core/source/plugins/lucide-icons";
import { metaSchema, pageSchema } from "fumadocs-core/source/schema";
import type * as PageTree from "fumadocs-core/page-tree";
import { defineDocs } from "fumadocs-mdx/macro";
import { z } from "zod";
import { docsRoute } from "./shared";

// The content is the repository's docs/ folder, so ADRs, evals and release notes are pages without moving them.
const docs = defineDocs({
  dir: "../docs",
  docs: {
    schema: pageSchema.extend({
      /** A shorter name for the sidebar than the page title. */
      sidebarTitle: z.string().optional(),
    }),
    postprocess: {
      includeProcessedMarkdown: true,
    },
  },
  meta: {
    schema: metaSchema,
  },
});

/** A separator named `@Tab` in docs/meta.json starts a tab: everything until the next one is that tab's sidebar. */
const TAB = /^@(.+)$/;

function splitIntoTabs(root: PageTree.Root): PageTree.Root {
  const tabs: PageTree.Folder[] = [];
  for (const node of root.children) {
    const tab =
      node.type === "separator" && typeof node.name === "string" ? TAB.exec(node.name) : null;
    if (tab) {
      tabs.push({ $id: `tab:${tab[1]}`, type: "folder", name: tab[1], root: true, children: [] });
      continue;
    }
    const current = tabs.at(-1);
    if (!current)
      throw new Error('docs/meta.json must start with a tab separator, such as "---@Docs---"');
    current.children.push(node);
  }
  return { ...root, children: tabs };
}

export const source = loader({
  baseUrl: docsRoute,
  source: docs.toFumadocsSource(),
  plugins: [lucideIconsPlugin()],
  pageTree: {
    transformers: [
      {
        file(node, filePath) {
          const file = filePath ? this.storage.read(filePath) : undefined;
          const short =
            file?.format === "page"
              ? (file.data as { sidebarTitle?: string }).sidebarTitle
              : undefined;
          return short ? { ...node, name: short } : node;
        },
        root: splitIntoTabs,
      },
    ],
  },
});

export const docsLlms = llms(source, {
  renderPage: async (page) => `# ${page.data.title} (${page.url})

${await page.data.getText("processed")}`,
  renderUrl: (item) => (/^\/.*\.(md|txt)$/.test(item.url) ? `/llms.mdx${item.url}` : item.url),
});
