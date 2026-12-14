CREATE TABLE net_worth_snapshots (
  month TEXT PRIMARY KEY,
  net_worth_cents INTEGER NOT NULL,
  recorded_at INTEGER NOT NULL
);
