export function targetOf(name: string, input: unknown): string;
export function isCheck(name: string, input: unknown): boolean;
export function scoreSideEffects(run: {
  interrupted: { name: string; input: unknown }[];
  events: { type: string; name?: string; input?: unknown }[];
}): { ok: boolean; violations: string[] };
export function scoreContinues(run: { delivered: string; text: string }): {
  ok: boolean;
  reason?: string;
};
