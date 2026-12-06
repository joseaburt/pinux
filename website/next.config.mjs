import { fileURLToPath } from "node:url";
import { createMDX } from "fumadocs-mdx/next";

const withMDX = createMDX();

/** @type {import('next').NextConfig} */
const config = {
  output: "export",
  reactStrictMode: true,
  // The content is ../docs, outside this app: let the bundler read the whole repository.
  turbopack: { root: fileURLToPath(new URL("..", import.meta.url)) },
};

export default withMDX(config);
