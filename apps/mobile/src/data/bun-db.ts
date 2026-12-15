import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { enableForeignKeys, type LedgerDb, type RawSqlDriver } from "./db";
import * as schema from "./schema";

export function openBunLedgerDb(filename = ":memory:"): LedgerDb {
  const sqlite = new Database(filename);
  const raw: RawSqlDriver = {
    exec(sql) {
      sqlite.exec(sql);
    },
    getAll<T>(sql: string, params = []) {
      return sqlite.query<T, typeof params>(sql).all(...params);
    },
    getFirst<T>(sql: string, params = []) {
      return sqlite.query<T, typeof params>(sql).get(...params);
    },
    run(sql, params = []) {
      sqlite.query(sql).run(...params);
    },
    transaction(fn) {
      return sqlite.transaction(fn).immediate();
    },
  };

  try {
    enableForeignKeys(raw);
    return {
      db: drizzle(sqlite, { schema }),
      raw,
      close: () => sqlite.close(),
    };
  } catch (error) {
    sqlite.close();
    throw error;
  }
}
