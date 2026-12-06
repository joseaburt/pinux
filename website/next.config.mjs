import { fileURLToPath } from "node:url";
import { createMDX } from "fumadocs-mdx/next";

const withMDX = createMDX();

// GitHub Pages serves the site under /<repo>; the deploy workflow sets it. Locally it is empty.
const basePath = process.env.PAGES_BASE_PATH ?? "";

/** @type {import('next').NextConfig} */
const config = {
  output: "export",
  reactStrictMode: true,
  basePath,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  // The content is ../docs, outside this app: let the bundler read the whole repository.
  turbopack: { root: fileURLToPath(new URL("..", import.meta.url)) },
};

export default withMDX(config);
