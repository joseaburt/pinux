export interface EvalCase {
  id: string;
  kind: "partial-text" | "tool-unfinished" | "tool-finished";
  prompt: string;
  cutAfter: { chars?: number; tool?: "start" | "finish" };
}
export const CASES: EvalCase[];
