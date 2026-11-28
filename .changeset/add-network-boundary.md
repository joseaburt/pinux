---
"@pinux/universe-srt": patch
---

Network contract: the boundary only lets the universe's domains out. The contract suite now checks a host in the list against one that is not, HTTPS, wildcards (subdomains only, never the base domain or a look-alike), a direct connection that skips the proxy, a name lookup and an empty list. Violations are reported once per target, and what macOS reads for every process (`.CFUserTextEncoding`) is left out.
