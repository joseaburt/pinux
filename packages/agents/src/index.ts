import "./events.js";

export { agentsModule, type AgentsModuleOptions } from "./module.js";
export { AgentsService, type AgentsServiceOptions } from "./service.js";
export {
  AgentRuntimePort,
  AgentsPort,
  SessionMoverPort,
  type AgentRuntime,
  type Agents,
  type BoundaryNeeds,
  type TurnBoundary,
  type ClassifiedFailure,
  type FailureEvidence,
  type MoveResult,
  type MoveStatus,
  type RuntimeEvent,
  type Session,
  type SessionMover,
  type SessionStore,
  type Turn,
  type TurnInput,
} from "./ports.js";
export { AgentsError, isAgentsError, type AgentsErrorCode } from "./errors.js";
export { continuationMessage, hasProgress, type TurnProgress } from "./continuation.js";
export {
  compareLines,
  completeLines,
  isSafeSessionId,
  publishFile,
  sha256,
  transferSession,
  type Relation,
  type TransferInput,
} from "./session-files.js";
export { createStateSessionStore } from "./session-store.js";
export { createFailureClassifier, type ClassifierRules } from "./classify.js";
export {
  findExecutable,
  installReadPaths,
  spawnConfined,
  spawnLines,
  withBinOnPath,
  type SpawnLinesOptions,
  type SpawnedConfined,
  type SpawnedLines,
} from "./process.js";
export { readOnlyUniverse, scrubEnv } from "./boundary.js";
export type {
  AgentEvent,
  AgentEventOf,
  FailureKind,
  OpenOptions,
  PermissionMode,
  SessionRecord,
  SessionRef,
  TurnFailure,
  TurnResult,
  UniverseOptions,
} from "./types.js";
