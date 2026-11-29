import { defineState, type StateStore } from "@pinux/harness";
import { TokenCountsSchema, type TokenCounts } from "@pinux/accounts";
import { z } from "zod";
import type { SessionStore } from "./ports.js";
import type { SessionRecord, UniverseOptions } from "./types.js";

const Record_ = z.object({
  provider: z.string(),
  accountId: z.string(),
  sessionId: z.string(),
  cwd: z.string(),
  title: z.string(),
  model: z.string().optional(),
  effort: z.string().optional(),
  permissionMode: z.enum(["plan", "acceptEdits", "bypassPermissions"]).optional(),
  universe: z
    .object({
      root: z.string().optional(),
      level: z.enum(["none", "read", "read-write"]).optional(),
      zones: z
        .array(z.object({ path: z.string(), level: z.enum(["none", "read", "read-write"]) }))
        .readonly()
        .optional(),
      allowDomains: z.array(z.string()).readonly().optional(),
      useProjectFile: z.boolean().optional(),
      origin: z.enum(["option", "code"]).optional(),
      unrestricted: z.object({ reason: z.string() }).optional(),
    })
    .optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
const Entry = z.object({ record: Record_, cumulative: z.record(z.string(), TokenCountsSchema) });
const Sessions = defineState(1, z.object({ sessions: z.record(z.string(), Entry) }));
const KEY = "agents/sessions";

type Stored = z.infer<typeof Record_>;

/** What was stored, as a record: optional fields that are absent stay absent (a property set to `undefined` is not the same). */
function toRecord(stored: Stored): SessionRecord {
  const { universe, ...rest } = stored;
  if (!universe) return rest;
  const defined = Object.fromEntries(
    Object.entries(universe).filter(([, value]) => value !== undefined),
  ) as UniverseOptions;
  return { ...rest, universe: defined };
}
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
      const entry = (await state.read(KEY, Sessions))?.sessions[keyOf(provider, sessionId)];
      return entry ? { record: toRecord(entry.record), cumulative: entry.cumulative } : undefined;
    },
    async list() {
      const all = Object.values((await state.read(KEY, Sessions))?.sessions ?? {}).map((e) =>
        toRecord(e.record),
      );
      return all.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
  };
}
