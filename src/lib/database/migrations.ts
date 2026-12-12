/**
 * Ordered schema migrations, run by `initializeDatabase` in db.ts. Each runs
 * exactly once per install. Append new ones; never edit one that has shipped.
 */
export const MIGRATIONS: string[] = [
  // 1 — TVmaze becomes the data source. The TMDB-keyed tables can't be
  // converted offline, so they're rebuilt empty (history was exported first).
  `
    DROP TABLE IF EXISTS watch_events;
    DROP TABLE IF EXISTS episode_cache;
    DROP TABLE IF EXISTS tracked_shows;

    CREATE TABLE tracked_shows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tvmaze_id INTEGER NOT NULL UNIQUE,
      name TEXT NOT NULL,
      status TEXT NOT NULL CHECK (
        status IN (
          'Running',
          'Ended',
          'In Development',
          'To Be Determined'
        )
      ),
      poster_url TEXT,
      backdrop_url TEXT,
      number_of_seasons INTEGER NOT NULL,
      number_of_episodes INTEGER NOT NULL,
      first_air_date TEXT,
      last_air_date TEXT,
      networks TEXT,

      tracking_state TEXT NOT NULL CHECK (
        tracking_state IN (
          'active',
          'casual',
          'later',
          'stopped',
          'unfollowed'
        )
      ),
      is_favorite INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0, 1)),
      notes TEXT,
      first_watch_date TEXT,
      last_watch_date TEXT,
      -- TVmaze's own updated stamp for the data we hold, compared against
      -- /updates/shows to decide whether the show needs a re-sync.
      tvmaze_updated INTEGER
    );

    CREATE TABLE episode_cache (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      show_id INTEGER NOT NULL,
      tvmaze_id INTEGER NOT NULL UNIQUE,
      season_number INTEGER NOT NULL CHECK (season_number >= 0),
      season_name TEXT,
      episode_number INTEGER NOT NULL CHECK (episode_number > 0),
      name TEXT,
      -- A full ISO timestamp when the air time is known, otherwise a bare
      -- YYYY-MM-DD. See airing.ts.
      airs_at TEXT,
      image_url TEXT,
      runtime INTEGER CHECK (runtime >= 0),
      FOREIGN KEY (show_id) REFERENCES tracked_shows(id) ON DELETE CASCADE,
      UNIQUE(show_id, season_number, episode_number)
    );

    -- NOTE: tvmaze_episode_id is NOT UNIQUE in watch_events because the same
    -- episode can be watched multiple times (rewatches). Each watch creates a
    -- new row.
    CREATE TABLE watch_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      show_id INTEGER NOT NULL,
      tvmaze_episode_id INTEGER NOT NULL,
      season_number INTEGER NOT NULL CHECK (season_number >= 0),
      episode_number INTEGER NOT NULL CHECK (episode_number > 0),
      watch_date TEXT NOT NULL,
      FOREIGN KEY (show_id) REFERENCES tracked_shows(id) ON DELETE CASCADE
    );

    CREATE INDEX idx_episode_cache_show_id ON episode_cache(show_id);
    CREATE INDEX idx_watch_events_show_id ON watch_events(show_id);
  `,

  // 2 — Smaller images. Posters switch to TVmaze's medium size in place (same
  // image, different folder). Backdrops need a re-fetch to find the smallest,
  // so every show is marked stale and the next app-open sync refreshes them.
  `
    UPDATE tracked_shows
    SET poster_url = replace(poster_url, '/original_untouched/', '/medium_portrait/'),
        tvmaze_updated = NULL;
    DELETE FROM user_preferences WHERE key = 'last_sync_at';
  `,

  // 3 — "Mark as ended" for shows TVmaze still lists as ongoing.
  `
    ALTER TABLE tracked_shows ADD COLUMN marked_ended INTEGER NOT NULL DEFAULT 0
      CHECK (marked_ended IN (0, 1));
  `,

  // 4 — Posters and headers the user picked. Sync never touches these.
  `
    ALTER TABLE tracked_shows ADD COLUMN custom_poster_url TEXT;
    ALTER TABLE tracked_shows ADD COLUMN custom_backdrop_url TEXT;
  `,

  // 5 — Artwork comes from TMDB. Existing shows start without an ID; the next
  // app-open sync finds one for each (see syncIfDue).
  `
    ALTER TABLE tracked_shows ADD COLUMN tmdb_id INTEGER;
  `,

  // 6 — "unfollowed" becomes "not_tracking": it also covers shows that are
  // only kept for a list. SQLite can't change a CHECK constraint, so the
  // table is rebuilt with the same rows and IDs (foreign keys are off during
  // migrations, so dropping the old table leaves episodes and watches alone).
  `
    CREATE TABLE tracked_shows_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tvmaze_id INTEGER NOT NULL UNIQUE,
      tmdb_id INTEGER,
      name TEXT NOT NULL,
      status TEXT NOT NULL CHECK (
        status IN (
          'Running',
          'Ended',
          'In Development',
          'To Be Determined'
        )
      ),
      poster_url TEXT,
      backdrop_url TEXT,
      custom_poster_url TEXT,
      custom_backdrop_url TEXT,
      number_of_seasons INTEGER NOT NULL,
      number_of_episodes INTEGER NOT NULL,
      first_air_date TEXT,
      last_air_date TEXT,
      networks TEXT,

      tracking_state TEXT NOT NULL CHECK (
        tracking_state IN (
          'active',
          'casual',
          'later',
          'stopped',
          'not_tracking'
        )
      ),
      is_favorite INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0, 1)),
      marked_ended INTEGER NOT NULL DEFAULT 0 CHECK (marked_ended IN (0, 1)),
      notes TEXT,
      first_watch_date TEXT,
      last_watch_date TEXT,
      -- TVmaze's own updated stamp for the data we hold, compared against
      -- /updates/shows to decide whether the show needs a re-sync.
      tvmaze_updated INTEGER
    );

    INSERT INTO tracked_shows_new (
      id, tvmaze_id, tmdb_id, name, status,
      poster_url, backdrop_url, custom_poster_url, custom_backdrop_url,
      number_of_seasons, number_of_episodes, first_air_date, last_air_date,
      networks, tracking_state, is_favorite, marked_ended, notes,
      first_watch_date, last_watch_date, tvmaze_updated
    )
    SELECT
      id, tvmaze_id, tmdb_id, name, status,
      poster_url, backdrop_url, custom_poster_url, custom_backdrop_url,
      number_of_seasons, number_of_episodes, first_air_date, last_air_date,
      networks,
      CASE tracking_state
        WHEN 'unfollowed' THEN 'not_tracking'
        ELSE tracking_state
      END,
      is_favorite, marked_ended, notes,
      first_watch_date, last_watch_date, tvmaze_updated
    FROM tracked_shows;

    DROP TABLE tracked_shows;
    ALTER TABLE tracked_shows_new RENAME TO tracked_shows;
  `,

  // 7 — User-made lists of shows, in the user's order.
  `
    CREATE TABLE lists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE list_shows (
      list_id INTEGER NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
      show_id INTEGER NOT NULL REFERENCES tracked_shows(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      PRIMARY KEY (list_id, show_id)
    );

    -- Which lists a show is in, and the cascade when a show is deleted.
    CREATE INDEX idx_list_shows_show_id ON list_shows(show_id);
  `,

  // 8 — A remembered answer to "Mark previous episodes?" for a show: mark
  // them without asking, or never. NULL asks each time.
  `
    ALTER TABLE tracked_shows ADD COLUMN mark_previous TEXT
      CHECK (mark_previous IN ('always', 'never'));
  `,

  // 9 — Watches are matched to episodes by TVmaze episode ID rather than by
  // season and episode number, which a renumbering can change.
  `
    CREATE INDEX idx_watch_events_tvmaze_episode_id
      ON watch_events(tvmaze_episode_id);
  `,
];
