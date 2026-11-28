import { detectQuota } from "@pinux/accounts";
import { maskSecrets } from "@pinux/harness";
import type { ClassifiedFailure, FailureEvidence } from "./ports.js";

const short = (text: string): string => maskSecrets(text.replace(/\s+/g, " ").trim()).slice(0, 200);

/** Provider-specific rules for `createFailureClassifier`. */
export interface ClassifierRules {
  /** The text says the account has no valid session. */
  isAuth(text: string): boolean;
  /** The text is a passing problem (overloaded, connection dropped) that is worth retrying. */
  isTransient(text: string): boolean;
}

/**
 * The failure classifier every provider shares: recognized quota messages first (real texts, `detectQuota`), then the
 * provider's own rules. Only RECOGNIZED messages count as quota: a process that dies for no reason is `unknown`
 * (it may be a bad request, and rotating would burn another account's quota for nothing).
 */
export function createFailureClassifier(
  rules: ClassifierRules,
  now: () => Date = () => new Date(),
) {
  return (evidence: FailureEvidence): ClassifiedFailure => {
    const text = evidence.said;
    const quota = detectQuota(text, now());
    if (quota) {
      return {
        kind: quota.kind === "account" ? "quota-account" : "quota-limit",
        message: short(quota.message),
        ...(quota.resetsAt ? { resetsAt: quota.resetsAt } : {}),
      };
    }
    if (rules.isAuth(text))
      return { kind: "auth", message: short(text) || "The account has no signed-in session." };
    if (rules.isTransient(text)) return { kind: "transient", message: short(text) };
    const how = evidence.signal ? `signal ${evidence.signal}` : `exit ${String(evidence.exitCode)}`;
    return { kind: "unknown", message: short(text) || `The CLI ended without an answer (${how}).` };
  };
}
