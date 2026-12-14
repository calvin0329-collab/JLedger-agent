ALTER TABLE transactions ADD COLUMN suggestion_confidence TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE transactions ADD COLUMN suggestion_note TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE transactions ADD COLUMN proposed_category TEXT;
--> statement-breakpoint
ALTER TABLE transactions ADD COLUMN proposed_subcategory TEXT;
--> statement-breakpoint
CREATE TABLE categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  icon TEXT NOT NULL DEFAULT 'tag',
  color TEXT NOT NULL DEFAULT '#8E8E93',
  sort INTEGER NOT NULL DEFAULT 0,
  type TEXT NOT NULL,
  is_system INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE subcategories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL,
  name TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0,
  is_system INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE classification_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  pattern TEXT NOT NULL,
  category TEXT NOT NULL,
  subcategory TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'correction',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE category_proposals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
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
);
