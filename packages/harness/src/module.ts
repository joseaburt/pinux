import type { EventBus } from "./events.js";
import type { Binding, PlugBinding, Port, Requirement } from "./ports.js";
import type { StateStore } from "./state.js";

/** What a module receives when the harness builds it. */
export interface ModuleContext {
  readonly module: string;
  /** The harness data folder. */
  readonly home: string;
  readonly state: StateStore;
  readonly events: EventBus;
  /** An in Port offered by a module this one lists in `dependsOn`. */
  get<T>(port: Port<T>): T;
  /** The only Plug of a required out Port (`one`). */
  plug<T>(port: Port<T>): T;
  /** Every Plug of an out Port, with the name of the Plug that brings each. */
  plugs<T>(port: Port<T>): readonly PlugBinding<T>[];
  /** The Plug of an `optional` out Port, if one was added. */
  optionalPlug<T>(port: Port<T>): T | undefined;
}

/** What `setup` returns: the in Port implementations and optional lifecycle hooks. */
export interface ModuleInstance {
  readonly provides: readonly Binding[];
  start?(): void | Promise<void>;
  stop?(): void | Promise<void>;
}

/** A functionality with its Ports (Accounts, Agents, Memory…). */
export interface Module {
  readonly name: string;
  /** Names of the modules whose in Ports this one uses. They start first and stop last. */
  readonly dependsOn?: readonly string[];
  /** The out Ports this module needs, checked when the harness is created. */
  readonly requires?: readonly Requirement[];
  /** The in Ports this module offers. `setup` must return exactly these. */
  readonly provides: readonly Port<unknown>[];
  setup(context: ModuleContext): ModuleInstance | Promise<ModuleInstance>;
}

/** Declares a module. Returns it frozen. */
export function defineModule(module: Module): Module {
  return Object.freeze({ ...module });
}
