import {
  ensureTaxonomySeeded,
  runMigrations,
  runSqliteDriverSmokeTest,
  type LedgerDb,
} from "../data";

export interface LedgerInitHooks {
  migrate?: (ledger: LedgerDb) => void;
  seed?: (ledger: LedgerDb) => void;
  smoke?: (ledger: LedgerDb) => void;
}

/**
 * Opens an owned LedgerDb handle, runs migrations, taxonomy seeding, and
 * driver smoke checks, and closes the handle if any post-open step throws.
 */
export function initializeOwnedLedger(
  openDb: () => LedgerDb,
  hooks: LedgerInitHooks = {},
): LedgerDb {
  const migrate = hooks.migrate ?? runMigrations;
  const seed = hooks.seed ?? ensureTaxonomySeeded;
  const smoke = hooks.smoke ?? runSqliteDriverSmokeTest;

  const ledger = openDb();
  try {
    migrate(ledger);
    seed(ledger);
    smoke(ledger);
    return ledger;
  } catch (error) {
    try {
      ledger.close();
    } catch {}
    throw error;
  }
}
