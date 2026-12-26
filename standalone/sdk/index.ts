// Standalone shim for the server-side SDK surface used by
// server/src/actions.ts: defineAction, z, ActionsModule, Ctx.
// Rewritten from the call sites in this repo; not the Muse SDK.

import type { BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { z, type ZodType } from "zod";

export { z };

export interface Ctx {
  // Returns the Drizzle database handle typed by the caller's schema,
  // mirroring the real SDK so `ctx.db<typeof schema>()` keeps its
  // typing at call sites; the standalone runtime returns its one
  // SQLite-backed handle.
  db<T extends Record<string, unknown> = Record<string, unknown>>(): BunSQLiteDatabase<T>;
  // In Muse this pushes query invalidations to connected clients.
  // Standalone has no push channel; the web client polls instead, so
  // this is a no-op.
  invalidateQueries(opts: {
    queryKeys: readonly (readonly string[])[];
  }): void;
}

export interface ActionDef<Req, Res> {
  description?: string;
  request: ZodType<Req>;
  response: ZodType<Res>;
  handler: (ctx: Ctx, args: Req) => Promise<Res> | Res;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ActionsModule = Record<string, ActionDef<any, any>>;

export function defineAction<Req, Res>(
  def: ActionDef<Req, Res>,
): ActionDef<Req, Res> {
  return def;
}
