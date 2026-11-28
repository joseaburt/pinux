import { inPort, outPort } from "@pinux/harness";
import type { Access, Decision, ResolveInput, Universe, UniverseViolation } from "./types.js";

/** What a path really is on this system. */
export interface PathInfo {
  /** The real path: links resolved. For a path that does not exist yet, the real path of its closest existing folder plus the rest. */
  readonly real: string;
  /** True for an existing file that has more than one name (a hard link). */
  readonly hardLinked: boolean;
}

/** Out Port: how paths are looked up on this system. The default Plug uses the file system of the machine. */
export interface PathResolver {
  /** The person's home folder, absolute and real. */
  readonly home: string;
  /** False on file systems that treat `Foo` and `foo` as one name (macOS by default). */
  readonly caseSensitive: boolean;
  /** Looks up an absolute path. Rejects when it cannot be resolved (a link loop, for example). */
  inspect(path: string): Promise<PathInfo>;
}

/** A project file as found on disk. */
export interface ProjectFile {
  /** Where it was found. */
  readonly path: string;
  readonly text: string;
}

/** Out Port: where the project's universe file comes from. The default Plug reads `<dir>/.pinux/universe.json`. */
export interface UniverseSource {
  /** Returns the file of the project in `dir`, or `undefined` when it has none. */
  read(dir: string): Promise<ProjectFile | undefined>;
}

/** What the Universe module offers (in Port). */
export interface Universes {
  /** Builds the universe of a session from the folder, the project file, the options and the defaults. */
  resolve(input: ResolveInput): Promise<Universe>;
  /**
   * Says whether `path` is allowed for `access`, and why. It looks at the real path, so `..`, `~` and links cannot fool it.
   * This is the harness's check, for clear errors and for the API; the operating system is the guarantee.
   */
  check(universe: Universe, path: string, access: Access): Promise<Decision>;
  /** Like `check`, but throws `UNIVERSE_ESCAPE` when the path is not allowed. */
  assert(universe: Universe, path: string, access: Access): Promise<void>;
  /** Records something the boundary stopped, as a `universe.violation` event. */
  report(violation: UniverseViolation): void;
}

/** In Port: the Universe module. */
export const UniversesPort = inPort<Universes>("universe.Universes");
/** Out Port: the file system lookups. */
export const PathResolverPort = outPort<PathResolver>("universe.PathResolver");
/** Out Port: the project's universe file. */
export const UniverseSourcePort = outPort<UniverseSource>("universe.UniverseSource");
