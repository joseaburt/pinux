import "./events.js";

export { accountsModule, type AccountsModuleOptions } from "./module.js";
export { AccountRegistry, type AccountRegistryOptions } from "./registry.js";
export {
  AccountProviderPort,
  AccountsPort,
  UsageReaderPort,
  type AccountProvider,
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
  type DiscoveredAccount,
  type LoginCommand,
  type ProcessEnv,
  type ProviderId,
} from "./types.js";
