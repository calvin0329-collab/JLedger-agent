ALTER TABLE accounts ADD COLUMN opening_date TEXT;
--> statement-breakpoint
ALTER TABLE transactions ADD COLUMN posted_date TEXT;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS statements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER NOT NULL,
  statement_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  balance_cents INTEGER NOT NULL,
  minimum_due_cents INTEGER,
  created_at INTEGER NOT NULL
);
