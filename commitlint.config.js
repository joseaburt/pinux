export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "header-max-length": [2, "always", 72],
  },
  // Dependabot writes "ci: Bump x from a to b", which breaks the subject-case rule.
  ignores: [(message) => /^(ci|build)(\(.+\))?: Bump .+ from .+ to .+/.test(message)],
};
