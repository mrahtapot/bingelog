import {
  PREF_KEY as LIBRARY_PREFERENCES_KEY,
  setFavoriteOrder,
} from "@/src/hooks/use-library-preferences";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as SQLite from "expo-sqlite";
import { todayKey } from "../airing";
import { refreshEpisodeNotifications } from "../notifications";
import { db, migrate, schemaVersion } from "./db";
import { MIGRATIONS } from "./migrations";
import { setPreference } from "./preferences";
import { LAST_SYNC_KEY, syncFinished } from "./sync";

/**
 * Exporting and importing everything the user has made: shows, episodes,
 * watches and lists. An export is a copy of the whole database; an import
 * takes only that data from it. Settings stay as each phone has them, except
 * two that describe the data (see copyData).
 */

/** Parents before children, so foreign keys hold while copying. */
const DATA_TABLES = [
  "tracked_shows",
  "episode_cache",
  "watch_events",
  "lists",
  "list_shows",
];

/** Where an imported file is put while it's checked and migrated. */
const IMPORT_NAME = "import.db";

const SQLITE_HEADER = "SQLite format 3\0";

const NOT_AN_EXPORT = "That file isn't a Bingelog export.";

/** A plain filesystem path, as SQLite wants, from a `file://` URI. */
function toPath(uri: string) {
  return decodeURIComponent(uri.replace(/^file:\/\//, ""));
}

function toUri(path: string) {
  return path.startsWith("file://") ? path : `file://${path}`;
}

/** Writes a clean copy of the database and opens the share sheet for it. */
export async function exportData() {
  const file = new File(Paths.cache, `bingelog-${todayKey()}.db`);
  if (file.exists) file.delete();
  // A consistent snapshot, even while the app keeps writing.
  db.runSync("VACUUM INTO ?", [toPath(file.uri)]);

  await Sharing.shareAsync(file.uri, {
    mimeType: "application/vnd.sqlite3",
    UTI: "public.database",
    dialogTitle: "Export Bingelog data",
  });
}

/**
 * Replaces all the data with an export's. The file is checked and brought up
 * to the current schema first; the replacement is one transaction, so a
 * failure leaves the current data as it was.
 */
export async function importData(fileUri: string) {
  const bytes = await new File(fileUri).bytes();
  const header = String.fromCharCode(...bytes.slice(0, SQLITE_HEADER.length));
  if (header !== SQLITE_HEADER) throw new Error(NOT_AN_EXPORT);

  // A sync finishing mid-import would write to shows by their old IDs.
  await syncFinished();

  // Next to app.db, which is where openDatabaseSync looks by default.
  const directory = db.databasePath.slice(0, db.databasePath.lastIndexOf("/"));
  const copy = new File(toUri(directory), IMPORT_NAME);
  if (copy.exists) copy.delete();
  copy.write(bytes);

  try {
    const imported = SQLite.openDatabaseSync(IMPORT_NAME);
    try {
      const version = schemaVersion(imported);
      const hasShows = imported.getFirstSync(
        `SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'tracked_shows'`,
      );
      if (version === 0 || !hasShows) throw new Error(NOT_AN_EXPORT);
      if (version > MIGRATIONS.length) {
        throw new Error(
          "That export is from a newer version of Bingelog. Update the app first.",
        );
      }
      migrate(imported);
    } finally {
      imported.closeSync();
    }

    copyData(toPath(copy.uri));
  } finally {
    try {
      SQLite.deleteDatabaseSync(IMPORT_NAME);
    } catch {
      // Already gone.
    }
  }

  await refreshEpisodeNotifications();
}

function copyData(importedPath: string) {
  db.runSync("ATTACH DATABASE ? AS imported", [importedPath]);
  try {
    const importedPreference = <T>(key: string): T | null => {
      const row = db.getFirstSync<{ value: string }>(
        `SELECT value FROM imported.user_preferences WHERE key = ?`,
        [key],
      );
      return row ? (JSON.parse(row.value) as T) : null;
    };

    db.withTransactionSync(() => {
      for (const table of [...DATA_TABLES].reverse()) {
        db.runSync(`DELETE FROM main.${table}`);
      }
      for (const table of DATA_TABLES) {
        const columns = db
          .getAllSync<{ name: string }>(`PRAGMA main.table_info(${table})`)
          .map((column) => column.name)
          .join(", ");
        db.runSync(
          `INSERT INTO main.${table} (${columns})
           SELECT ${columns} FROM imported.${table}`,
        );
      }

      // How fresh the imported data is: keeping this phone's last sync time
      // would skip what changed on TVmaze in between. Without one, the next
      // sync checks every show.
      const lastSync = importedPreference<number>(LAST_SYNC_KEY);
      if (lastSync === null) {
        db.runSync(`DELETE FROM main.user_preferences WHERE key = ?`, [
          LAST_SYNC_KEY,
        ]);
      } else {
        setPreference(LAST_SYNC_KEY, lastSync);
      }

      // The favourites' order is show IDs, which the import just replaced.
      const library = importedPreference<{ favoriteOrder?: number[] }>(
        LIBRARY_PREFERENCES_KEY,
      );
      setFavoriteOrder(library?.favoriteOrder ?? []);
    });
  } finally {
    db.runSync("DETACH DATABASE imported");
  }
}
