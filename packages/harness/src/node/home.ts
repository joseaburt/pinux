import { homedir } from "node:os";
import { join, resolve } from "node:path";

/** Where the harness keeps its data. */
export interface HomeOptions {
  /** Explicit folder. Wins over everything else. */
  home?: string | undefined;
  env?: Readonly<Record<string, string | undefined>> | undefined;
}

/** Folder where the harness keeps its data: option > `PINUX_HOME` > `~/.pinux`. */
export function resolveHome(options: HomeOptions = {}): string {
  const env = options.env ?? process.env;
  const raw = options.home ?? nonEmpty(env["PINUX_HOME"]) ?? join(homedir(), ".pinux");
  const expanded =
    raw === "~" ? homedir() : raw.startsWith("~/") ? join(homedir(), raw.slice(2)) : raw;
  return resolve(expanded);
}

function nonEmpty(value: string | undefined): string | undefined {
  return value === undefined || value.trim() === "" ? undefined : value;
}
