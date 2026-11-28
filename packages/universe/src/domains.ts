const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;

/** The outcome of reading a domain pattern: the normalized pattern, or why it is not valid. */
export type DomainParse = { ok: true; pattern: string } | { ok: false; reason: string };

/**
 * Reads `example.com` or `*.example.com`. The wildcard stands for subdomains only and needs a base of two labels
 * (`*.com` is too broad). No scheme, port, path, IP address or bare `*`: the network layer decides by host name.
 */
export function parseDomain(input: string): DomainParse {
  const pattern = input.trim().toLowerCase().replace(/\.$/, "");
  if (pattern === "") return { ok: false, reason: "it is empty" };
  if (pattern === "*") return { ok: false, reason: "a bare * would allow every host" };
  if (/[^\x21-\x7e]/.test(pattern)) {
    return {
      ok: false,
      reason: "it has spaces or non-ASCII characters (write internationalized names in punycode)",
    };
  }
  if (pattern.includes("://") || /[/?#@:]/.test(pattern)) {
    return { ok: false, reason: "give the host name only, with no scheme, port, path or login" };
  }
  const wildcard = pattern.startsWith("*.");
  const host = wildcard ? pattern.slice(2) : pattern;
  if (host.includes("*"))
    return { ok: false, reason: "the wildcard is only valid as a leading `*.`" };
  if (IPV4.test(host))
    return { ok: false, reason: "IP addresses are not allowed: use a host name" };
  const labels = host.split(".");
  if (!labels.every((label) => LABEL.test(label))) {
    return { ok: false, reason: "it is not a valid host name" };
  }
  if (wildcard && labels.length < 2) {
    return { ok: false, reason: "`*.` needs a base of two labels, for example `*.example.com`" };
  }
  return { ok: true, pattern };
}

/** True when `host` is allowed by `pattern`. A wildcard matches subdomains, not the base. */
export function matchesDomain(pattern: string, host: string): boolean {
  const name = host.toLowerCase().replace(/\.$/, "");
  if (!pattern.startsWith("*.")) return name === pattern;
  return name.endsWith(pattern.slice(1)) && name.length > pattern.length - 1;
}
