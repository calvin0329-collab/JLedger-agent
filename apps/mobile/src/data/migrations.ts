import {
  CATEGORY_SEED, SUBCATEGORIES, TX_TYPES, categoriesForType,
} from "../../../../packages/core/src/index";
import type { LedgerDb } from "./db";
import { categories, settings, subcategories } from "./schema";

export interface Migration {
  version: number;
  name: string;
  // Execute one statement at a time so a driver's batch handling cannot hide a failure.
  sql: readonly string[];
}

export const MIGRATIONS: readonly Migration[] = [{
  version: 1,
  name: "initial_ledger",
  sql: [
    `CREATE TABLE accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      opening_balance_cents INTEGER NOT NULL DEFAULT 0,
      archived INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      type TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      category TEXT NOT NULL,
      subcategory TEXT NOT NULL DEFAULT '',
      line_items TEXT NOT NULL DEFAULT '[]',
      merchant TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
      to_account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
      date TEXT NOT NULL,
      time TEXT,
      status TEXT NOT NULL DEFAULT 'confirmed',
      source TEXT NOT NULL DEFAULT 'manual',
      suggestion_confidence TEXT NOT NULL DEFAULT '',
      suggestion_note TEXT NOT NULL DEFAULT '',
      proposed_category TEXT,
      proposed_subcategory TEXT,
      fingerprint TEXT NOT NULL DEFAULT '',
      updated_at INTEGER NOT NULL,
      origin_ref TEXT,
      created_at INTEGER NOT NULL
    )`,
    `CREATE INDEX idx_transactions_fingerprint ON transactions(fingerprint)`,
    `CREATE TABLE budgets (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      category TEXT NOT NULL UNIQUE,
      limit_cents INTEGER NOT NULL
    )`,
    `CREATE TABLE net_worth_snapshots (
      month TEXT PRIMARY KEY NOT NULL,
      net_worth_cents INTEGER NOT NULL,
      recorded_at INTEGER NOT NULL
    )`,
    `CREATE TABLE settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    )`,
    `CREATE TABLE categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      name TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT 'tag',
      color TEXT NOT NULL DEFAULT '#8E8E93',
      sort INTEGER NOT NULL DEFAULT 0,
      type TEXT NOT NULL,
      is_system INTEGER NOT NULL DEFAULT 0,
      archived INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE subcategories (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      category TEXT NOT NULL,
      name TEXT NOT NULL,
      sort INTEGER NOT NULL DEFAULT 0,
      is_system INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE classification_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      kind TEXT NOT NULL,
      pattern TEXT NOT NULL,
      category TEXT NOT NULL,
      subcategory TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'correction',
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE category_proposals (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      kind TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT '',
      proposed_name TEXT NOT NULL DEFAULT '',
      proposed_category TEXT NOT NULL DEFAULT '',
      proposed_subcategory TEXT NOT NULL DEFAULT '',
      proposed_icon TEXT NOT NULL DEFAULT 'tag',
      proposed_color TEXT NOT NULL DEFAULT '#8E8E93',
      tx_id INTEGER,
      reason TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      role TEXT NOT NULL,
      content_json TEXT NOT NULL,
      tool_call_id TEXT,
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE chat_summary (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      upto_message_id INTEGER REFERENCES chat_messages(id) ON DELETE SET NULL,
      summary_text TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
    `CREATE TABLE attachments (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      local_uri TEXT NOT NULL,
      sha256 TEXT NOT NULL UNIQUE,
      ocr_text TEXT NOT NULL DEFAULT '',
      ocr_confidence REAL,
      status TEXT NOT NULL DEFAULT 'queued',
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE pending_actions (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      tool_name TEXT NOT NULL,
      args_json TEXT NOT NULL,
      preview_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'waiting',
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE statement_imports (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      account_id INTEGER REFERENCES accounts(id) ON DELETE SET NULL,
      period TEXT NOT NULL,
      file_name TEXT NOT NULL,
      created_at INTEGER NOT NULL
    )`,
    `CREATE TABLE statement_lines (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      import_id INTEGER NOT NULL REFERENCES statement_imports(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      description TEXT NOT NULL,
      match_tx_id INTEGER REFERENCES transactions(id) ON DELETE SET NULL,
      match_status TEXT NOT NULL DEFAULT 'unmatched'
    )`,
    `CREATE TABLE outbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
      kind TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      tries INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    )`,
  ],
}];

export function runMigrations({ raw }: LedgerDb, migrations = MIGRATIONS): void {
  raw.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY NOT NULL,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
  `);
  for (const migration of [...migrations].sort((a, b) => a.version - b.version)) {
    raw.transaction(() => {
      if (raw.getFirst("SELECT version FROM schema_migrations WHERE version = ?", [migration.version])) {
        return;
      }
      for (const statement of migration.sql) raw.run(statement);
      raw.run("INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)", [
        migration.version, migration.name, Date.now(),
      ]);
    });
  }
}

const TAXONOMY_SEEDED = "taxonomy_seeded";

export function ensureTaxonomySeeded({ db, raw }: LedgerDb): void {
  raw.transaction(() => {
    if (raw.getFirst("SELECT key FROM settings WHERE key = ?", [TAXONOMY_SEEDED])) return;

    let sort = 0;
    for (const type of TX_TYPES) {
      for (const name of categoriesForType(type)) {
        const meta = CATEGORY_SEED[name];
        db.insert(categories).values({
          name,
          displayName: meta?.displayName ?? name,
          icon: meta?.icon,
          color: meta?.color,
          sort: sort++,
          type,
          isSystem: 1,
        }).onConflictDoNothing({ target: categories.name }).run();

        for (const [subSort, sub] of (SUBCATEGORIES[name] ?? []).entries()) {
          if (raw.getFirst("SELECT id FROM subcategories WHERE category = ? AND name = ?", [name, sub])) {
            continue;
          }
          db.insert(subcategories).values({
            category: name, name: sub, sort: subSort, isSystem: 1,
          }).run();
        }
      }
    }
    db.insert(settings).values({ key: TAXONOMY_SEEDED, value: "1" }).run();
  });
}
