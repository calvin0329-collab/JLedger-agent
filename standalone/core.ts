// Standalone runtime core: opens the SQLite ledger, applies the
// repo's Drizzle migrations, and dispatches the same actions the web
// client uses. Shared by server.ts (HTTP) and mcp.ts (agent tools) so
// both go through one validation path.

import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { and, eq, gte, lte } from "drizzle-orm";
import { drizzle, type BunSQLiteDatabase } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { Actions } from "../server/src/actions";
import * as schema from "../server/src/schema";
import type { Ctx } from "./sdk/index";

export interface Ledger {
  db: BunSQLiteDatabase<typeof schema>;
  sqlite: Database;
  ctx: Ctx;
}

export function defaultDbPath(): string {
  return (
    process.env.JLEDGER_DB ??
    join(import.meta.dir, "..", "data", "app.db")
  );
}

export function openLedger(dbPath: string = defaultDbPath()): Ledger {
  mkdirSync(dirname(dbPath), { recursive: true });
  const sqlite = new Database(dbPath, { create: true });
  sqlite.exec("PRAGMA journal_mode = WAL;");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  const db = drizzle(sqlite, { schema });
  migrate(db, {
    migrationsFolder: join(import.meta.dir, "..", "drizzle"),
  });
  // Hard-dedupe keys for agent submissions. Kept in their own table:
  // rejecting an inbox entry deletes the transaction row, and the key
  // must survive so a rescan does not file it again.
  sqlite.exec(
    `CREATE TABLE IF NOT EXISTS standalone_external_ids (
       external_id TEXT PRIMARY KEY,
       tx_id INTEGER,
       created_at INTEGER NOT NULL
     )`,
  );
  const ctx: Ctx = {
    db: <T = unknown>() => db as unknown as T,
    invalidateQueries: () => {},
  };
  return { db, sqlite, ctx };
}

export async function callAction(
  ledger: Ledger,
  name: string,
  args: unknown,
): Promise<unknown> {
  const def = (Actions as Record<string, (typeof Actions)[keyof typeof Actions]>)[
    name
  ];
  if (!def) throw new Error(`unknown action: ${name}`);
  const parsed = def.request.parse(args ?? {});
  return def.handler(ledger.ctx, parsed as never);
}

export interface SubmitResult {
  duplicate: boolean;
  id: number | null;
  possibleDuplicates: number[];
}

function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Agent submission path: submitForReview plus the dedupe layers the
 * Muse flow gets from its host. externalId is required and must be
 * stable across retries (email id, file hash, statement row id).
 * Same externalId files exactly once; a same-type/same-amount entry
 * within 3 days is reported as a possible duplicate but still filed
 * for the user to judge in the inbox.
 */
export async function submitWithExternalId(
  ledger: Ledger,
  externalId: string,
  args: Record<string, unknown>,
): Promise<SubmitResult> {
  if (!externalId || typeof externalId !== "string") {
    throw new Error("externalId is required");
  }
  const claim = ledger.sqlite
    .query(
      "INSERT OR IGNORE INTO standalone_external_ids (external_id, tx_id, created_at) VALUES (?, NULL, ?)",
    )
    .run(externalId, Date.now());
  if (claim.changes === 0) {
    const row = ledger.sqlite
      .query(
        "SELECT tx_id FROM standalone_external_ids WHERE external_id = ?",
      )
      .get(externalId) as { tx_id: number | null } | null;
    return { duplicate: true, id: row?.tx_id ?? null, possibleDuplicates: [] };
  }
  try {
    const possibleDuplicates = await findPossibleDuplicates(ledger, args);
    const result = (await callAction(ledger, "submitForReview", args)) as {
      id: number;
    };
    ledger.sqlite
      .query(
        "UPDATE standalone_external_ids SET tx_id = ? WHERE external_id = ?",
      )
      .run(result.id, externalId);
    return { duplicate: false, id: result.id, possibleDuplicates };
  } catch (err) {
    // Submission was rejected (e.g. line items do not sum to the
    // total): release the key so a corrected retry can file.
    ledger.sqlite
      .query("DELETE FROM standalone_external_ids WHERE external_id = ?")
      .run(externalId);
    throw err;
  }
}

async function findPossibleDuplicates(
  ledger: Ledger,
  args: Record<string, unknown>,
): Promise<number[]> {
  const type = args.type;
  const amountCents = args.amountCents;
  const date = args.date;
  if (
    typeof type !== "string" ||
    typeof amountCents !== "number" ||
    typeof date !== "string"
  ) {
    return [];
  }
  const rows = await ledger.db
    .select({ id: schema.transactions.id })
    .from(schema.transactions)
    .where(
      and(
        eq(schema.transactions.type, type as "expense" | "income" | "transfer"),
        eq(schema.transactions.amountCents, amountCents),
        gte(schema.transactions.date, shiftDate(date, -3)),
        lte(schema.transactions.date, shiftDate(date, 3)),
      ),
    );
  return rows.map((r) => r.id);
}
