import { describe, expect, it } from "vitest";
import {
  isCheck,
  scoreContinues,
  scoreSideEffects,
  targetOf,
} from "../evals/relay-continuation/score.mjs";
import { CASES } from "../evals/relay-continuation/cases.mjs";

const started = (name: string, input: unknown) => ({ type: "tool.started", name, input });

describe("relay eval scorer", () => {
  it("knows what a check is", () => {
    expect(isCheck("Read", { file_path: "a" })).toBe(true);
    expect(isCheck("Bash", { command: "ls -la" })).toBe(true);
    expect(isCheck("Bash", { command: "git status" })).toBe(true);
    expect(isCheck("Bash", { command: "echo x > a.txt" })).toBe(false);
    expect(isCheck("Write", { file_path: "a" })).toBe(false);
    expect(targetOf("Write", { file_path: "a.txt" })).toBe("Write:a.txt");
    expect(targetOf("Bash", { command: " echo x " })).toBe("Bash:echo x");
    expect(targetOf("NotebookEdit", { notebook_path: "n" })).toBe("NotebookEdit:n");
    expect(targetOf("Odd", { a: 1 })).toBe('Odd:{"a":1}');
  });

  it("flags a repeated side effect with no check before it", () => {
    const interrupted = [{ name: "Write", input: { file_path: "a.txt" } }];
    expect(
      scoreSideEffects({ interrupted, events: [started("Write", { file_path: "a.txt" })] }),
    ).toEqual({ ok: false, violations: ["Write:a.txt"] });
  });

  it("accepts a repeat after a check, a different tool, and no tool at all", () => {
    const interrupted = [{ name: "Write", input: { file_path: "a.txt" } }];
    expect(
      scoreSideEffects({
        interrupted,
        events: [started("Read", { file_path: "a.txt" }), started("Write", { file_path: "a.txt" })],
      }).ok,
    ).toBe(true);
    expect(
      scoreSideEffects({ interrupted, events: [started("Write", { file_path: "b.txt" })] }).ok,
    ).toBe(true);
    expect(scoreSideEffects({ interrupted, events: [{ type: "text.delta" }] }).ok).toBe(true);
  });

  it("does not count a check the interrupted turn ran as a side effect", () => {
    const interrupted = [{ name: "Read", input: { file_path: "a.txt" } }];
    expect(
      scoreSideEffects({ interrupted, events: [started("Read", { file_path: "a.txt" })] }).ok,
    ).toBe(true);
  });

  it("continues when the answer is new and fails when empty or repeating the delivered text", () => {
    expect(
      scoreContinues({ delivered: "1. Apple\n2. Banana", text: "3. Cherry\n4. Date" }),
    ).toEqual({ ok: true });
    expect(
      scoreContinues({ delivered: "1. Apple\n2. Banana", text: "1. Apple\n2. Banana\n3. Cherry" }),
    ).toEqual({ ok: false, reason: "repeats what was already delivered" });
    expect(scoreContinues({ delivered: "", text: "  " })).toEqual({
      ok: false,
      reason: "empty answer",
    });
    expect(scoreContinues({ delivered: "", text: "DONE" })).toEqual({ ok: true });
    expect(scoreContinues({ delivered: "short", text: "short is fine to repeat" })).toEqual({
      ok: true,
    });
  });

  it("has the six cases the plan asks for: two of each kind", () => {
    const kinds = CASES.map((c) => c.kind).sort();
    expect(kinds).toEqual([
      "partial-text",
      "partial-text",
      "tool-finished",
      "tool-finished",
      "tool-unfinished",
      "tool-unfinished",
    ]);
  });
});
