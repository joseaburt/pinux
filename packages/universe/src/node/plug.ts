import { bind, definePlug, type Plug } from "@pinux/harness";
import { PathResolverPort, UniverseSourcePort } from "../ports.js";
import { createNodePathResolver, type NodePathResolverOptions } from "./path-resolver.js";
import { createProjectFileSource } from "./project-file.js";

/** The Node Plug: looks paths up on this machine and reads `.pinux/universe.json` from the working folder. */
export async function nodeUniverse(options: NodePathResolverOptions = {}): Promise<Plug> {
  return definePlug({
    name: "universe-node",
    provides: [
      bind(PathResolverPort, await createNodePathResolver(options)),
      bind(UniverseSourcePort, createProjectFileSource()),
    ],
  });
}
