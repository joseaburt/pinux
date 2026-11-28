/** What had reached the person, and which tools had run, when a turn was cut by a limit. */
export interface TurnProgress {
  /** Text already delivered (completed blocks plus the fragment being written). */
  text: string;
  tools: { name: string; input: unknown; done: boolean }[];
}

/** True when part of a turn already reached the person. */
export const hasProgress = (progress: TurnProgress): boolean =>
  progress.text.trim() !== "" || progress.tools.length > 0;

const brief = (input: unknown): string => {
  const text = input === undefined ? "" : typeof input === "string" ? input : JSON.stringify(input);
  return text.length > 200 ? `${text.slice(0, 200)}…` : text;
};

/**
 * The message that resumes a turn that was cut halfway, on another account. It is the same conversation, so it must not
 * start over, repeat what was already said, or run again a tool that may have taken effect.
 */
export function continuationMessage(input: {
  from: string;
  to: string;
  forked: boolean;
  progress: TurnProgress;
}): string {
  const { progress } = input;
  const finished = progress.tools.filter((t) => t.done);
  const unknown = progress.tools.filter((t) => !t.done);
  return [
    `[pinux] This conversation moved from account ${input.from} to ${input.to} because the previous one reached its limit.`,
    input.forked
      ? "Both accounts had advanced the session, so this is a forked copy with the same history."
      : "It is the same conversation and the same history.",
    "Your last turn was cut off by that limit. Continue exactly where it stopped: do not start over, do not repeat what you already wrote, and do not re-read the repository without need.",
    progress.text.trim() !== ""
      ? `This is what you had already written to the person (do not repeat it):\n"""\n${progress.text.trim()}\n"""`
      : "",
    finished.length > 0
      ? `These tool calls already finished. Do NOT run them again: ${finished.map((t) => `${t.name} ${brief(t.input)}`).join("; ")}.`
      : "",
    unknown.length > 0
      ? `These tool calls were started and MAY OR MAY NOT have taken effect before the cut. Before doing any of them again, check the current state (read the file, list the folder, look at git status). Never repeat something that already took effect: ${unknown.map((t) => `${t.name} ${brief(t.input)}`).join("; ")}.`
      : "",
  ]
    .filter((line) => line !== "")
    .join("\n\n");
}
