import * as SQLite from "expo-sqlite";
import { MIGRATIONS } from "./migrations";

// The change listener lets screens reload when data changes (useLiveReload).
export const db = SQLite.openDatabaseSync("app.db", {
  enableChangeListener: true,
});

/**
 * Brings the schema up to date. `PRAGMA user_version` records how many
 * migrations have run, so only the pending ones run, each in a transaction.
 */
export function initializeDatabase() {
  db.execSync(`
    CREATE TABLE IF NOT EXISTS user_preferences (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  migrate(db);
}

/** How many migrations have run on `database` — its schema version. */
export function schemaVersion(database: SQLite.SQLiteDatabase) {
  const row = database.getFirstSync<{ user_version: number }>(
    "PRAGMA user_version",
  );
  return row?.user_version ?? 0;
}

/**
 * Runs the migrations `database` hasn't had yet — the app's own, or a backup
 * being imported from an older version of the app.
 */
export function migrate(database: SQLite.SQLiteDatabase) {
  const current = schemaVersion(database);

  // Off while migrating, so a migration that rebuilds a table (create a copy,
  // drop the original, rename the copy) doesn't cascade-delete the rows that
  // point at it. It can't be switched inside a transaction, hence out here;
  // each migration checks every reference itself before it commits.
  database.execSync("PRAGMA foreign_keys = OFF");
  try {
    for (let version = current + 1; version <= MIGRATIONS.length; version++) {
      database.withTransactionSync(() => {
        database.execSync(MIGRATIONS[version - 1]);
        const broken = database.getAllSync("PRAGMA foreign_key_check");
        if (broken.length > 0) {
          throw new Error(
            `Migration ${version} left ${broken.length} broken references`,
          );
        }
        database.execSync(`PRAGMA user_version = ${version}`);
      });
    }
  } finally {
    database.execSync("PRAGMA foreign_keys = ON");
  }
}
