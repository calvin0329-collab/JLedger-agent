import { openDatabaseSync } from "expo-sqlite";
import { drizzle } from "drizzle-orm/expo-sqlite";
import { enableForeignKeys, type LedgerDb, type RawSqlDriver } from "./db";
import * as schema from "./schema";

export function openExpoLedgerDb(name = "jledger.db"): LedgerDb {
  const sqlite = openDatabaseSync(name);
  const raw: RawSqlDriver = {
    exec(sql) {
      sqlite.execSync(sql);
    },
    getAll<T>(sql: string, params = []) {
      return sqlite.getAllSync<T>(sql, params);
    },
    getFirst<T>(sql: string, params = []) {
      return sqlite.getFirstSync<T>(sql, params);
    },
    run(sql, params = []) {
      sqlite.runSync(sql, params);
    },
    transaction(fn) {
      sqlite.execSync("BEGIN IMMEDIATE");
      try {
        const result = fn();
        sqlite.execSync("COMMIT");
        return result;
      } catch (error) {
        try {
          sqlite.execSync("ROLLBACK");
        } catch {}
        throw error;
      }
    },
  };

  try {
    enableForeignKeys(raw);
    return {
      db: drizzle(sqlite, { schema }),
      raw,
      close: () => sqlite.closeSync(),
    };
  } catch (error) {
    sqlite.closeSync();
    throw error;
  }
}
