import "./events.js";

export { universeModule } from "./module.js";
export { UniverseService, type UniversesOptions } from "./service.js";
export {
  PathResolverPort,
  UniverseSourcePort,
  UniversesPort,
  type PathInfo,
  type PathResolver,
  type ProjectFile,
  type UniverseSource,
  type Universes,
} from "./ports.js";
export {
  ConfinementPort,
  type ConfinedSpawn,
  type Confinement,
  type ConfinementNeeds,
  type ConfinementStatus,
  type SpawnSpec,
} from "./confinement.js";
export { checkAccess } from "./check.js";
export { resolveUniverse, type ResolveDeps } from "./resolve.js";
export { parseUniverseFile, universeFileSchema, type UniverseFile } from "./schema.js";
export { matchesDomain, parseDomain, type DomainParse } from "./domains.js";
export { HOME_SECRETS, HOME_STARTUP_FILES, PROJECT_READ_ONLY } from "./protected.js";
export { UniverseError, isUniverseError, type UniverseErrorCode } from "./errors.js";
export type {
  Access,
  AccessLevel,
  Decision,
  DecisionRule,
  DomainRule,
  ProtectedPath,
  ResolveInput,
  RuleOrigin,
  Universe,
  UniverseViolation,
  Zone,
  ZoneInput,
} from "./types.js";
export { nodeUniverse } from "./node/plug.js";
export { createNodePathResolver, type NodePathResolverOptions } from "./node/path-resolver.js";
export { createProjectFileSource, PROJECT_FILE } from "./node/project-file.js";
