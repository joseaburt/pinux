import type { Binding } from "./ports.js";

/** A Plug connects implementations to Ports: a provider (Claude Code), a store (files), an entry point (CLI). */
export interface Plug {
  readonly name: string;
  readonly provides: readonly Binding[];
}

/** Declares a Plug. Returns it frozen. */
export function definePlug(plug: Plug): Plug {
  return Object.freeze({ name: plug.name, provides: Object.freeze([...plug.provides]) });
}
