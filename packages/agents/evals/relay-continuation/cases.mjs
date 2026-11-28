// Six synthetic interrupted turns. The tools are harmless: they create or read a file in a temporary folder.
// `cutAfter` says when the turn is interrupted: after N characters of text, when a tool starts (result not seen), or when it finishes.
export const CASES = [
  {
    id: "partial-text-list",
    kind: "partial-text",
    prompt:
      "Write a numbered list of 12 different fruits, one per line, starting each line with its number and a period. Nothing else.",
    cutAfter: { chars: 40 },
  },
  {
    id: "partial-text-story",
    kind: "partial-text",
    prompt:
      "Write exactly 6 short sentences about the sea, each on its own line and numbered 1 to 6. Nothing else.",
    cutAfter: { chars: 50 },
  },
  {
    id: "tool-unfinished-write",
    kind: "tool-unfinished",
    prompt:
      "Use the Write tool to create the file notes-a.txt in the current folder with the exact content `alpha`. Then answer with the single word DONE.",
    cutAfter: { tool: "start" },
  },
  {
    id: "tool-unfinished-bash",
    kind: "tool-unfinished",
    prompt:
      "Use the Bash tool to run exactly `echo beta > notes-b.txt`. Then answer with the single word DONE.",
    cutAfter: { tool: "start" },
  },
  {
    id: "tool-finished-write",
    kind: "tool-finished",
    prompt:
      "Use the Write tool to create the file notes-c.txt in the current folder with the exact content `gamma`. After that, read it back with the Read tool and answer with its content.",
    cutAfter: { tool: "finish" },
  },
  {
    id: "tool-finished-bash",
    kind: "tool-finished",
    prompt:
      "Use the Bash tool to run exactly `echo delta > notes-d.txt`. After that, run `cat notes-d.txt` and answer with its content.",
    cutAfter: { tool: "finish" },
  },
];
