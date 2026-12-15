import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import type * as schema from "./schema";

type SqlParam = string | number | boolean | null | Uint8Array;

export interface RawSqlDriver {
  exec(sql: string): void;
  getAll<T>(sql: string, params?: SqlParam[]): T[];
  getFirst<T>(sql: string, params?: SqlParam[]): T | null;
  run(sql: string, params?: SqlParam[]): void;
  transaction<T>(fn: () => T): T;
}

export type LedgerDb = {
  db: BaseSQLiteDatabase<"sync", unknown, typeof schema>;
  raw: RawSqlDriver;
  close(): void;
};

export function enableForeignKeys(raw: RawSqlDriver): void {
  raw.exec("PRAGMA foreign_keys = ON;");
  if (raw.getFirst<{ foreign_keys: number }>("PRAGMA foreign_keys")?.foreign_keys !== 1) {
    throw new Error("SQLite foreign key enforcement is disabled");
  }
}

export function runSqliteDriverSmokeTest({ raw }: LedgerDb): void {
  const rollback = new Error("Smoke test rollback");
  try {
    raw.transaction(() => {
      raw.exec(`
        CREATE TEMP TABLE ledger_smoke_parent (id INTEGER PRIMARY KEY, label TEXT NOT NULL);
        CREATE TEMP TABLE ledger_smoke_child (
          parent_id INTEGER NOT NULL REFERENCES ledger_smoke_parent(id)
        );
      `);
      const label = "绑定 ' ?";
      raw.run("INSERT INTO ledger_smoke_parent VALUES (?, ?)", [1, label]);
      const rows = raw.getAll<{ label: string }>(
        "SELECT label FROM ledger_smoke_parent WHERE id = ?", [1],
      );
      if (rows.length !== 1 || rows[0]?.label !== label) {
        throw new Error("SQLite parameter binding smoke test failed");
      }
      raw.run("INSERT INTO ledger_smoke_child VALUES (?)", [1]);
      let rejected = false;
      try {
        raw.run("INSERT INTO ledger_smoke_child VALUES (?)", [2]);
      } catch (error) {
        if (!/foreign key/i.test(String(error))) throw error;
        rejected = true;
      }
      if (!rejected) throw new Error("SQLite accepted an invalid foreign key");
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }

  if (raw.getFirst(
    "SELECT name FROM sqlite_temp_master WHERE name IN (?, ?)",
    ["ledger_smoke_parent", "ledger_smoke_child"],
  )) {
    throw new Error("SQLite transaction did not roll back");
  }
}
