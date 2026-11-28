import "./events.js";

export { accountsModule, type AccountsModuleOptions } from "./module.js";
export {
  ACCOUNT_COOLDOWN_MS,
  AUTH_COOLDOWN_MS,
  AccountPoolService,
  LIMIT_COOLDOWN_MS,
  WARNING_PERCENT,
  type AccountPoolOptions,
} from "./pool.js";
export { detectQuota, parseResetTime, type QuotaSignal } from "./quota.js";
export {
  AccountSelectorPort,
  LruRoundRobinSelector,
  type AccountSelector,
  type SelectorCandidate,
} from "./selector.js";
export { AccountRegistry, type AccountRegistryOptions } from "./registry.js";
export {
  AccountPoolPort,
  AccountProviderPort,
  AccountsPort,
  UsageReaderPort,
  type AccountProvider,
  type AccountPool,
  type Accounts,
  type UsageReader,
} from "./ports.js";
export { AccountsError, isAccountsError, type AccountsErrorCode } from "./errors.js";
export {
  BILLING_ENV_VARS,
  canonicalPath,
  isDirectory,
  normalizePath,
  pathExists,
  slugify,
  stripBillingEnv,
} from "./kit.js";
export {
  AccountSchema,
  TokenCountsSchema,
  type Account,
  type AccountActivity,
  type AccountUsage,
  type TokenCounts,
  type TokenUsage,
  type UsageReading,
  type UsageWindow,
  type AccountHealth,
  type AccountIdentity,
  type AccountProblem,
  type AcquireQuery,
  type Lease,
  type LimitReport,
  type PoolAccountState,
  type PoolAccountStatus,
  type CooldownKind,
  type ResumeResult,
  type DiscoveredAccount,
  type LoginCommand,
  type ProcessEnv,
  type ProviderId,
} from "./types.js";
