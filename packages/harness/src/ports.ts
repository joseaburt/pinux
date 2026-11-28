/**
 * A Port is a typed contract. Direction `in` is what a module offers (called by the SDK, the CLI…);
 * direction `out` is what a module needs from outside (a provider, a store). Ports are identified
 * by name, so two copies of a package still agree on them.
 */
export interface Port<T> {
  readonly name: string;
  readonly direction: "in" | "out";
  /** Type-only marker; never set at runtime. */
  readonly __type?: T;
}

/** A Port the module offers (called by the SDK, the CLI…). */
export function inPort<T>(name: string): Port<T> {
  return Object.freeze({ name, direction: "in" as const });
}

/** A Port the module needs from outside (a provider, a store). */
export function outPort<T>(name: string): Port<T> {
  return Object.freeze({ name, direction: "out" as const });
}

/** An implementation of a Port. */
export interface Binding<T = unknown> {
  readonly port: Port<T>;
  readonly value: T;
}

/** An implementation of a Port. */
export function bind<T>(port: Port<T>, value: T): Binding<T> {
  return { port, value };
}

/** What a module needs from an out Port. */
export interface Requirement {
  readonly port: Port<unknown>;
  /** `one`: exactly one Plug; `many`: at least one; `optional`: zero or one; `any`: zero or more. */
  readonly cardinality: "one" | "many" | "optional" | "any";
}

/** Needs exactly one Plug for this Port. */
export const one = (port: Port<unknown>): Requirement => ({ port, cardinality: "one" });
/** Needs at least one Plug for this Port. */
export const many = (port: Port<unknown>): Requirement => ({ port, cardinality: "many" });
/** Zero or one Plug for this Port. */
export const optional = (port: Port<unknown>): Requirement => ({ port, cardinality: "optional" });
/** Zero or more Plugs for this Port. */
export const any = (port: Port<unknown>): Requirement => ({ port, cardinality: "any" });

/** An implementation of an out Port together with the name of the Plug that brings it. */
export interface PlugBinding<T> {
  readonly plug: string;
  readonly value: T;
}
