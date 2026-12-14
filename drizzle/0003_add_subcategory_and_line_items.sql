ALTER TABLE transactions ADD COLUMN subcategory TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE transactions ADD COLUMN line_items TEXT NOT NULL DEFAULT '[]';
