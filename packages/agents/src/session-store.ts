import { defineState, type StateStore } from "@pinux/harness";
import { TokenCountsSchema, type TokenCounts } from "@pinux/accounts";
import { z } from "zod";
import type { SessionStore } from "./ports.js";
import type { SessionRecord } from "./types.js";

const Record_ = z.object({
  provider: z.string(),
  accountId: z.string(),
  sessionId: z.string(),
  cwd: z.string(),
  title: z.string(),
  model: z.string().optional(),
  effort: z.string().optional(),
  permissionMode: z.enum(["plan", "acceptEdits", "bypassPermissions"]).optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
const Entry = z.object({ record: Record_, cumulative: z.record(z.string(), TokenCountsSchema) });
const Sessions = defineState(1, z.object({ sessions: z.record(z.string(), Entry) }));
const KEY = "agents/sessions";
const keyOf = (provider: string, sessionId: string): string => `${provider}:${sessionId}`;

/** Remembers sessions in the harness StateStore, so they can be listed and resumed after a restart. */
export function createStateSessionStore(state: StateStore): SessionStore {
  return {
    async save(record: SessionRecord, cumulative: Record<string, TokenCounts>): Promise<void> {
      await state.update(KEY, Sessions, (current) => ({
        sessions: {
          ...current?.sessions,
          [keyOf(record.provider, record.sessionId)]: { record, cumulative },
        },
      }));
    },
    async get(provider, sessionId) {
      return (await state.read(KEY, Sessions))?.sessions[keyOf(provider, sessionId)];
    },
    async list() {
      const all = Object.values((await state.read(KEY, Sessions))?.sessions ?? {}).map(
        (e) => e.record,
      );
      return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
  };
}
