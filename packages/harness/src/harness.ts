import { createEventBus, type EventBus, type EventBusOptions } from "./events.js";
import { HarnessError } from "./errors.js";
import type { Module, ModuleContext, ModuleInstance } from "./module.js";
import { createFileStateStore } from "./node/file-state-store.js";
import { resolveHome } from "./node/home.js";
import type { Plug } from "./plug.js";
import type { PlugBinding, Port } from "./ports.js";
import { StateStorePort, type StateStore } from "./state.js";

/** Options of `Harness.create`. */
export interface HarnessOptions {
  /** Data folder. Default: `PINUX_HOME`, then `~/.pinux`. */
  home?: string;
  env?: Readonly<Record<string, string | undefined>>;
  modules: readonly Module[];
  plugs?: readonly Plug[];
  onHandlerError?: EventBusOptions["onHandlerError"];
}

interface Running {
  module: Module;
  instance: ModuleInstance;
  started: boolean;
}

/** The container: wires modules to Plugs, starts them in dependency order and stops them in reverse. */
export class Harness {
  readonly home: string;
  readonly events: EventBus;
  readonly #services = new Map<string, unknown>();
  readonly #running: Running[] = [];
  #stopped = false;

  private constructor(home: string, events: EventBus) {
    this.home = home;
    this.events = events;
  }

  static async create(options: HarnessOptions): Promise<Harness> {
    const modules = [...options.modules];
    const plugs = [...(options.plugs ?? [])];
    const order = plan(modules, plugs);
    const home = resolveHome({ home: options.home, env: options.env });
    const events = createEventBus(
      options.onHandlerError ? { onHandlerError: options.onHandlerError } : {},
    );
    const harness = new Harness(home, events);
    const plugBindings = indexPlugs(plugs);
    // The state store is a Port like any other: a Plug can replace the default file store.
    const state =
      (plugBindings.get(StateStorePort.name)?.[0]?.value as StateStore | undefined) ??
      createFileStateStore({ home });
    const owner = new Map<string, string>();

    try {
      for (const module of order) {
        const instance = await module.setup(
          contextFor(module, harness, state, plugBindings, owner),
        );
        checkInstance(module, instance);
        for (const binding of instance.provides) {
          harness.#services.set(binding.port.name, binding.value);
          owner.set(binding.port.name, module.name);
        }
        harness.#running.push({ module, instance, started: false });
      }
      for (const entry of harness.#running) {
        try {
          await entry.instance.start?.();
        } catch (error) {
          throw new HarnessError(
            "MODULE_START_FAILED",
            `Module "${entry.module.name}" failed to start: ${messageOf(error)}`,
            {
              cause: error,
            },
          );
        }
        entry.started = true;
        events.emit("harness.module.started", { module: entry.module.name });
      }
    } catch (error) {
      await harness.#stopAll().catch(() => undefined);
      throw error;
    }
    events.emit("harness.started", { modules: order.map((m) => m.name) });
    return harness;
  }

  /** The implementation of an in Port offered by any module. */
  get<T>(port: Port<T>): T {
    if (this.#stopped) throw stoppedError();
    if (!this.#services.has(port.name)) {
      throw new HarnessError(
        "UNKNOWN_PORT",
        `No module in this harness offers port "${port.name}". Add the module that provides it to Harness.create({ modules: [...] }).`,
      );
    }
    return this.#services.get(port.name) as T;
  }

  /** Stops the modules in reverse start order. Safe to call twice. */
  async stop(): Promise<void> {
    if (this.#stopped) return;
    this.#stopped = true;
    await this.#stopAll();
    this.events.emit("harness.stopped", {});
  }

  async #stopAll(): Promise<void> {
    const failures: { module: string; error: unknown }[] = [];
    for (const entry of [...this.#running].reverse()) {
      if (!entry.started) continue;
      try {
        await entry.instance.stop?.();
        this.events.emit("harness.module.stopped", { module: entry.module.name });
      } catch (error) {
        failures.push({ module: entry.module.name, error });
      }
    }
    this.#running.length = 0;
    if (failures.length > 0) {
      throw new HarnessError(
        "MODULE_STOP_FAILED",
        `Some modules failed to stop: ${failures.map((f) => `"${f.module}": ${messageOf(f.error)}`).join("; ")}`,
        { cause: failures[0]?.error, details: { modules: failures.map((f) => f.module) } },
      );
    }
  }
}

function stoppedError(): HarnessError {
  return new HarnessError(
    "HARNESS_STOPPED",
    "This harness was stopped. Create a new one with Harness.create().",
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function indexPlugs(plugs: readonly Plug[]): Map<string, PlugBinding<unknown>[]> {
  const index = new Map<string, PlugBinding<unknown>[]>();
  for (const plug of plugs) {
    for (const binding of plug.provides) {
      const list = index.get(binding.port.name) ?? [];
      list.push({ plug: plug.name, value: binding.value });
      index.set(binding.port.name, list);
    }
  }
  return index;
}

/** Validates modules and plugs and returns the modules in start order. Throws before anything runs. */
function plan(modules: readonly Module[], plugs: readonly Plug[]): Module[] {
  const names = new Set<string>();
  for (const m of modules) {
    if (names.has(m.name))
      throw new HarnessError(
        "DUPLICATE_MODULE",
        `Module "${m.name}" was added twice. Add each module once.`,
      );
    names.add(m.name);
  }
  const plugNames = new Set<string>();
  for (const p of plugs) {
    if (plugNames.has(p.name))
      throw new HarnessError(
        "DUPLICATE_PLUG",
        `Plug "${p.name}" was added twice. Add each plug once.`,
      );
    plugNames.add(p.name);
  }
  const offeredBy = new Map<string, string>();
  for (const m of modules) {
    for (const port of m.provides) {
      const other = offeredBy.get(port.name);
      if (other !== undefined) {
        throw new HarnessError(
          "DUPLICATE_PORT",
          `Port "${port.name}" is offered by both "${other}" and "${m.name}". A port has one provider.`,
        );
      }
      offeredBy.set(port.name, m.name);
    }
    for (const dep of m.dependsOn ?? []) {
      if (!names.has(dep)) {
        throw new HarnessError(
          "MISSING_MODULE",
          `Module "${m.name}" depends on module "${dep}", which was not added. Add it to Harness.create({ modules: [...] }).`,
        );
      }
    }
  }
  const index = indexPlugs(plugs);
  const problems: HarnessError[] = [];
  for (const m of modules) {
    for (const req of m.requires ?? []) {
      const found = index.get(req.port.name) ?? [];
      if ((req.cardinality === "one" || req.cardinality === "many") && found.length === 0) {
        problems.push(
          new HarnessError(
            "MISSING_PLUG",
            `Module "${m.name}" needs a plug for port "${req.port.name}". Add one to Harness.create({ plugs: [...] }).`,
            { details: { module: m.name, port: req.port.name } },
          ),
        );
      } else if (
        (req.cardinality === "one" || req.cardinality === "optional") &&
        found.length > 1
      ) {
        problems.push(
          new HarnessError(
            "AMBIGUOUS_PLUG",
            `Module "${m.name}" needs exactly one plug for port "${req.port.name}" but found ${String(found.length)} (${found.map((f) => `"${f.plug}"`).join(", ")}). Remove all but one.`,
            { details: { module: m.name, port: req.port.name } },
          ),
        );
      }
    }
  }
  if (problems[0]) {
    throw problems.length === 1
      ? problems[0]
      : new HarnessError(problems[0].code, problems.map((p) => p.message).join("\n"), {
          details: { problems: problems.map((p) => p.details) },
        });
  }
  return topologicalOrder(modules);
}

function topologicalOrder(modules: readonly Module[]): Module[] {
  const byName = new Map(modules.map((m) => [m.name, m]));
  const done = new Set<string>();
  const order: Module[] = [];
  const visit = (module: Module, path: readonly string[]): void => {
    if (done.has(module.name)) return;
    if (path.includes(module.name)) {
      throw new HarnessError(
        "MODULE_CYCLE",
        `Modules depend on each other in a cycle: ${[...path.slice(path.indexOf(module.name)), module.name].join(" → ")}. Remove one dependency.`,
      );
    }
    for (const dep of module.dependsOn ?? [])
      visit(byName.get(dep) as Module, [...path, module.name]);
    done.add(module.name);
    order.push(module);
  };
  for (const m of modules) visit(m, []);
  return order;
}

function checkInstance(module: Module, instance: ModuleInstance): void {
  const declared = new Set(module.provides.map((p) => p.name));
  const returned = new Set(instance.provides.map((b) => b.port.name));
  const missing = [...declared].filter((n) => !returned.has(n));
  const extra = [...returned].filter((n) => !declared.has(n));
  if (missing.length > 0 || extra.length > 0) {
    throw new HarnessError(
      "INVALID_MODULE",
      `Module "${module.name}" must provide exactly the ports it declares. Missing: ${missing.join(", ") || "none"}. Undeclared: ${extra.join(", ") || "none"}.`,
    );
  }
}

function contextFor(
  module: Module,
  harness: Harness,
  state: StateStore,
  plugBindings: ReadonlyMap<string, readonly PlugBinding<unknown>[]>,
  owner: ReadonlyMap<string, string>,
): ModuleContext {
  const required = new Map((module.requires ?? []).map((r) => [r.port.name, r]));
  const allowedOwners = new Set(module.dependsOn ?? []);
  const needPlugs = <T>(port: Port<T>): readonly PlugBinding<T>[] => {
    if (!required.has(port.name)) {
      throw new HarnessError(
        "UNKNOWN_PORT",
        `Module "${module.name}" asked for out port "${port.name}" without declaring it in "requires".`,
      );
    }
    return (plugBindings.get(port.name) ?? []) as PlugBinding<T>[];
  };
  return {
    module: module.name,
    home: harness.home,
    state,
    events: harness.events,
    get<T>(port: Port<T>): T {
      const from = owner.get(port.name);
      if (from === undefined || !allowedOwners.has(from)) {
        throw new HarnessError(
          "UNKNOWN_PORT",
          `Module "${module.name}" cannot use port "${port.name}": list the module that offers it in "dependsOn".`,
        );
      }
      return harness.get(port);
    },
    plug: <T>(port: Port<T>): T => {
      const [only] = needPlugs(port);
      if (only === undefined)
        throw new HarnessError("MISSING_PLUG", `No plug for port "${port.name}".`);
      return only.value;
    },
    plugs: needPlugs,
    optionalPlug: <T>(port: Port<T>): T | undefined => needPlugs(port)[0]?.value,
  };
}
