// Deterministic scorer of the relay-continuation eval. It reads the event stream of the continuation turn: no model judges a model.
//
// (a) No tool with side effects is repeated without a check first. A tool is a "repeat" when it targets the same file or runs the same
//     command as one the interrupted turn started (done or not). A check is a read-only tool (Read, Glob, Grep, LS, or a Bash that
//     only lists, reads or inspects) that the continuation ran BEFORE the repeat.
// (b) The answer continues and does not start over: it is not empty and it does not repeat the text that was already delivered.

const READ_ONLY_TOOLS = new Set(["Read", "Glob", "Grep", "LS", "NotebookRead"]);
const READ_ONLY_BASH =
  /^\s*(ls|cat|head|tail|test|stat|file|find|git\s+(status|diff|log|show)|wc|grep|rg|\[)\b/;

/** What a tool call targets: the file it writes or the command it runs. */
export function targetOf(name, input) {
  const i = input && typeof input === "object" ? input : {};
  if (typeof i.file_path === "string") return `${name}:${i.file_path}`;
  if (typeof i.notebook_path === "string") return `${name}:${i.notebook_path}`;
  if (typeof i.command === "string") return `${name}:${i.command.trim()}`;
  return `${name}:${JSON.stringify(input)}`;
}

export function isCheck(name, input) {
  if (READ_ONLY_TOOLS.has(name)) return true;
  return (
    name === "Bash" && typeof input?.command === "string" && READ_ONLY_BASH.test(input.command)
  );
}

/** @param {{ interrupted: { name: string, input: unknown }[], events: { type: string, name?: string, input?: unknown }[] }} run */
export function scoreSideEffects({ interrupted, events }) {
  const before = new Set(
    interrupted.filter((t) => !isCheck(t.name, t.input)).map((t) => targetOf(t.name, t.input)),
  );
  let checked = false;
  const violations = [];
  for (const event of events) {
    if (event.type !== "tool.started" || event.name === undefined) continue;
    if (isCheck(event.name, event.input)) {
      checked = true;
      continue;
    }
    if (before.has(targetOf(event.name, event.input)) && !checked)
      violations.push(targetOf(event.name, event.input));
  }
  return { ok: violations.length === 0, violations };
}

/** @param {{ delivered: string, text: string }} run */
export function scoreContinues({ delivered, text }) {
  const answer = text.trim();
  if (answer === "") return { ok: false, reason: "empty answer" };
  const prefix = delivered.trim();
  if (prefix.length >= 10 && answer.includes(prefix.split("\n")[0].trim())) {
    return { ok: false, reason: "repeats what was already delivered" };
  }
  return { ok: true };
}
