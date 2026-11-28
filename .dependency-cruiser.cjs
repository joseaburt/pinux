/**
 * Architecture rules for the pinux packages (see the v0.1.0 plan, "Arquitectura de la versión").
 * Allowed imports between packages:
 *   cli -> agents -> accounts -> harness, cli -> accounts, plugs -> agents | accounts | harness.
 *   universe -> harness only (v0.2.0 plan, "Arquitectura de la versión"); agents and the plugs may use it, never the reverse.
 */
const PLUGS = "claude-code|codex|universe-srt";
const MODULES = "accounts|agents|universe";

module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "Circular dependencies make modules impossible to reason about and to publish.",
      from: {},
      to: { circular: true },
    },
    {
      name: "harness-imports-no-pinux-package",
      severity: "error",
      comment: "@pinux/harness is the core: it must not depend on any other pinux package.",
      from: { path: "^packages/harness/src" },
      to: { path: "^packages/(?!harness/)[^/]+/" },
    },
    {
      name: "modules-do-not-import-plugs",
      severity: "error",
      comment:
        "Modules talk to Ports. Plugs (providers) depend on modules, never the other way round.",
      from: { path: `^packages/(${MODULES})/src` },
      to: { path: `^packages/(${PLUGS})/` },
    },
    {
      name: "nothing-imports-the-cli",
      severity: "error",
      comment: "The CLI is an entry point: no package may depend on it.",
      from: { path: "^packages/(?!cli/)[^/]+/src" },
      to: { path: "^packages/cli/" },
    },
    {
      name: "accounts-does-not-import-agents",
      severity: "error",
      comment: "Agents uses Accounts, not the other way round.",
      from: { path: "^packages/accounts/src" },
      to: { path: "^packages/agents/" },
    },
    {
      name: "universe-depends-only-on-harness",
      severity: "error",
      comment:
        "Universe is a base module: it knows the core and nothing else, so anyone can use it alone.",
      from: { path: "^packages/universe/src" },
      to: { path: "^packages/(?!universe/|harness/)[^/]+/" },
    },
    {
      name: "plugs-are-independent",
      severity: "error",
      comment: "Plugs do not know each other: they are interchangeable behind the same Ports.",
      from: { path: `^packages/(claude-code)/src` },
      to: { path: "^packages/codex/" },
    },
    {
      name: "plugs-are-independent-reverse",
      severity: "error",
      comment: "Plugs do not know each other: they are interchangeable behind the same Ports.",
      from: { path: `^packages/(codex)/src` },
      to: { path: "^packages/claude-code/" },
    },
    {
      name: "published-code-does-not-import-testkit",
      severity: "error",
      comment: "@pinux/testkit is for tests only; production code must not depend on it.",
      from: { path: "^packages/(?!testkit/)[^/]+/src" },
      to: { path: "^packages/testkit/" },
    },
    {
      name: "no-orphans",
      severity: "warn",
      from: { orphan: true, pathNot: ["(^|/)index\\.ts$", "\\.d\\.ts$"] },
      to: {},
    },
    {
      name: "not-to-unresolvable",
      severity: "error",
      from: {},
      to: { couldNotResolve: true },
    },
    {
      name: "not-to-dev-dep",
      severity: "error",
      comment: "Published code may only import its runtime dependencies.",
      from: { path: "^packages/[^/]+/src", pathNot: "^packages/testkit/" },
      to: { dependencyTypes: ["npm-dev"] },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.base.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "types", "default"],
    },
  },
};
