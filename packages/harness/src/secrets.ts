/**
 * Conservative secret detector for text that leaves the harness (events, errors, logs).
 * It masks the value, never the surrounding text, and prefers not to over-mask: only
 * unmistakable token shapes or a credential-looking variable name.
 */
const MASK = "[REDACTED]";

const PATTERNS: readonly (readonly [RegExp, string])[] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[PRIVATE KEY]"],
  [/\bsk-(?:ant-)?[A-Za-z0-9_-]{20,}/g, MASK],
  [/\bgh[pousr]_[A-Za-z0-9]{30,}/g, MASK],
  [/\bgithub_pat_[A-Za-z0-9_]{30,}/g, MASK],
  [/\bAKIA[0-9A-Z]{16}\b/g, MASK],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}/g, MASK],
  [/\bAIza[0-9A-Za-z_-]{35}\b/g, MASK],
  [/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, MASK],
  [/(\bAuthorization\s*:\s*)(?:Bearer|Basic|Token)\s+\S+/gi, `$1${MASK}`],
  [/\bBearer\s+[A-Za-z0-9._~+/-]{20,}=*/g, `Bearer ${MASK}`],
];

/** `NAME_KEY=value`, `token: value`, `"password": "value"`. A code reference (`process.env.KEY`, `$KEY`, `<your-key>`) is not a secret. */
const NAMED =
  /(\b[A-Za-z0-9_]*(?:API_?KEY|SECRET|TOKEN|PASSWORD|PASSWD|CREDENTIALS?)[A-Za-z0-9_]*["']?\s*[=:]\s*["']?)([^\s"',;]{6,})/gi;
const LOOKS_LIKE_CODE =
  /^(?:[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)+|\$\{?\w+\}?|<[^>]+>|\[[^\]]+\]|x{4,}|\*{4,}|\.{3,}|…)$/;

/** Replaces anything that looks like a credential with a placeholder. */
export function maskSecrets(text: string): string {
  let out = text;
  for (const [pattern, replacement] of PATTERNS) out = out.replace(pattern, replacement);
  return out.replace(NAMED, (whole, head: string, value: string) =>
    LOOKS_LIKE_CODE.test(value) || value === MASK ? whole : `${head}${MASK}`,
  );
}

/** Masks every string inside plain objects and arrays. Other values (dates, class instances) are returned as they are. */
export function maskDeep<T>(value: T): T {
  if (typeof value === "string") return maskSecrets(value) as T;
  if (Array.isArray(value)) return value.map((item: unknown) => maskDeep(item)) as T;
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) out[key] = maskDeep(item);
    return out as T;
  }
  return value;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}
