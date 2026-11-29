import type { Universe } from "@pinux/universe";

/** Names that hold a secret. A child that runs inside a universe does not inherit them: the agent can read its environment. */
const SECRET_NAME =
  /(?:TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIAL|API_?KEY|ACCESS_?KEY|PRIVATE_?KEY|SESSION_?KEY|AUTH)/i;

/** Variables that look like secrets but a CLI needs to find its account or its own program. */
const KEEP = /^(?:CLAUDE_CONFIG_DIR|CODEX_HOME|PINUX_[A-Z_]*BIN|PINUX_HOME)$/;

/** Variables that hand over a running agent with the keys of the person. */
const AGENTS = /^(?:SSH_AUTH_SOCK|GPG_AGENT_INFO|GNOME_KEYRING_CONTROL|SSH_ASKPASS)$/;

/**
 * The environment of a child that runs inside a universe: everything but what looks like a secret or a key agent.
 * The billing variables are already gone (Accounts removes them); this goes further, because anything the process
 * inherits is one `env` away from the agent.
 */
export function scrubEnv(
  env: Readonly<Record<string, string | undefined>>,
): Record<string, string | undefined> {
  return Object.fromEntries(
    Object.entries(env).filter(
      ([name]) => KEEP.test(name) || !(SECRET_NAME.test(name) || AGENTS.test(name)),
    ),
  );
}

/** The same universe, but nothing in it can be written. For a CLI whose permission mode meant read-only. */
export function readOnlyUniverse(universe: Universe): Universe {
  if (universe.unrestricted) return universe;
  return {
    ...universe,
    level: universe.level === "read-write" ? "read" : universe.level,
    zones: universe.zones.map((zone) =>
      zone.level === "read-write" ? { ...zone, level: "read" as const } : zone,
    ),
  };
}
