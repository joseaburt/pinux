import "./events.js";

export {
  ConfinementPort,
  type ConfinedSpawn,
  type Confinement,
  type ConfinementNeeds,
  type ConfinementStatus,
  type SpawnSpec,
} from "./confinement.js";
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
