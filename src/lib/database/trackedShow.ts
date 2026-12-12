import { DatabaseError, ShowNotFoundError } from "../errors";
import { db } from "./db";

export type ShowStatus =
  "Running" | "Ended" | "In Development" | "To Be Determined";

export type ShowMetadata = {
  tvmaze_id: number;
  /**
   * Set once TMDB's artwork is in `poster_url` / `backdrop_url`. Null when
   * TMDB doesn't have the show or couldn't be reached — the artwork is then
   * TVmaze's, and the scheduled artwork refresh tries TMDB again.
   */
  tmdb_id: number | null;
  name: string;
  status: ShowStatus;
  poster_url: string | null;
  backdrop_url: string | null;
  number_of_seasons: number;
  number_of_episodes: number;
  first_air_date: string | null;
  last_air_date: string | null;
  networks: string[];

  tvmaze_updated: number | null;
};

/**
 * `not_tracking` shows stay out of the library and app-open syncs. They're
 * kept only for their watch history or because they're in a list — once
 * neither applies they're deleted (see deleteShowIfUnused).
 */
export type TrackingState =
  "active" | "casual" | "later" | "stopped" | "not_tracking";

export type ShowTrackingData = {
  tracking_state: TrackingState;
  is_favorite: 0 | 1;
  notes: string | null;
  first_watch_date: string | null;
  last_watch_date: string | null;
  /**
   * The user marked an ongoing show as ended. Reading a show applies it to
   * `status`; the stored status stays TVmaze's. Sync clears it once the show
   * gets a new episode or season, or TVmaze calls it ended too.
   */
  marked_ended: 0 | 1;
  /**
   * Artwork the user picked. Reading a show applies these over `poster_url`
   * and `backdrop_url`, which stay the defaults (and keep updating, e.g. with
   * a new season's poster). Sync never touches these.
   */
  custom_poster_url: string | null;
  custom_backdrop_url: string | null;
  /**
   * A remembered answer to "Mark previous episodes?" when marking past
   * unwatched ones: mark them too without asking, or never. Null asks.
   */
  mark_previous: MarkPreviousChoice | null;
};

export type MarkPreviousChoice = "always" | "never";

export type ArtworkKind = "poster" | "backdrop";

export type TrackedShow = {
  id: number;
} & ShowMetadata &
  ShowTrackingData;

// Database row type - networks is JSON string, not array
type TrackedShowRow = Omit<TrackedShow, "networks"> & {
  networks: string;
};

function fromRow(row: TrackedShowRow): TrackedShow {
  return {
    ...row,
    status: row.marked_ended ? "Ended" : row.status,
    poster_url: row.custom_poster_url ?? row.poster_url,
    backdrop_url: row.custom_backdrop_url ?? row.backdrop_url,
    networks: JSON.parse(row.networks ?? "[]"),
  };
}

export function getShowById(id: number): TrackedShow {
  const row = db.getFirstSync<TrackedShowRow>(
    `SELECT * FROM tracked_shows WHERE id = ?`,
    [id],
  );

  if (!row) {
    throw new ShowNotFoundError(id, "id");
  }

  return fromRow(row);
}

export function getShowByTvmazeId(tvmazeId: number): TrackedShow | null {
  const row = db.getFirstSync<TrackedShowRow>(
    `SELECT * FROM tracked_shows WHERE tvmaze_id = ?`,
    [tvmazeId],
  );

  if (!row) {
    return null;
  }

  return fromRow(row);
}

export function getAllTrackedShows(): TrackedShow[] {
  const rows = db.getAllSync<TrackedShowRow>(`SELECT * FROM tracked_shows`);

  return rows.map(fromRow);
}

export function getAllActiveShows(): TrackedShow[] {
  const rows = db.getAllSync<TrackedShowRow>(
    `SELECT * FROM tracked_shows WHERE tracking_state = 'active'`,
  );

  return rows.map(fromRow);
}

/** TVmaze IDs of the shows in the library (tracked in any way). */
export function getLibraryTvmazeIds(): Set<number> {
  const rows = db.getAllSync<{ tvmaze_id: number }>(
    `SELECT tvmaze_id FROM tracked_shows WHERE tracking_state != 'not_tracking'`,
  );
  return new Set(rows.map((row) => row.tvmaze_id));
}

export function upsertShowFromApi(
  data: ShowMetadata,
  trackingState: TrackingState = "active",
) {
  try {
    const res = db.getFirstSync<{ id: number }>(
      `
      INSERT INTO tracked_shows (
        tvmaze_id, tmdb_id, name, status,
        poster_url, backdrop_url,
        number_of_seasons, number_of_episodes,
        first_air_date, last_air_date,
        networks,
        tracking_state, is_favorite, notes,
        first_watch_date, last_watch_date,
        tvmaze_updated
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL, NULL, NULL, ?)
      ON CONFLICT(tvmaze_id) DO UPDATE SET
        tmdb_id = excluded.tmdb_id,
        name = excluded.name,
        status = excluded.status,
        poster_url = excluded.poster_url,
        backdrop_url = excluded.backdrop_url,
        number_of_seasons = excluded.number_of_seasons,
        number_of_episodes = excluded.number_of_episodes,
        first_air_date = excluded.first_air_date,
        last_air_date = excluded.last_air_date,
        networks = excluded.networks,
        tracking_state = excluded.tracking_state,
        tvmaze_updated = excluded.tvmaze_updated
      RETURNING id
      `,
      [
        data.tvmaze_id,
        data.tmdb_id,
        data.name,
        data.status,
        data.poster_url,
        data.backdrop_url,
        data.number_of_seasons,
        data.number_of_episodes,
        data.first_air_date,
        data.last_air_date,
        JSON.stringify(data.networks),
        trackingState,
        data.tvmaze_updated,
      ],
    );

    if (!res) {
      throw new Error("Query returned null result");
    }

    return res.id;
  } catch (error) {
    throw new DatabaseError(
      `Failed to upsert show "${data.name}" (TVmaze ID: ${data.tvmaze_id})`,
      "upsertShowFromApi",
      error,
    );
  }
}

export function updateShowMetadata(localShowId: number, data: ShowMetadata) {
  try {
    db.runSync(
      `
      UPDATE tracked_shows SET
        tvmaze_id = ?,
        tmdb_id = ?,
        name = ?,
        status = ?,
        poster_url = ?,
        backdrop_url = ?,
        number_of_seasons = ?,
        number_of_episodes = ?,
        first_air_date = ?,
        last_air_date = ?,
        networks = ?,
        tvmaze_updated = ?
      WHERE id = ?
      `,
      [
        data.tvmaze_id,
        data.tmdb_id,
        data.name,
        data.status,
        data.poster_url,
        data.backdrop_url,
        data.number_of_seasons,
        data.number_of_episodes,
        data.first_air_date,
        data.last_air_date,
        JSON.stringify(data.networks),
        data.tvmaze_updated,
        localShowId,
      ],
    );
  } catch (error) {
    throw new DatabaseError(
      `Failed to update show metadata for "${data.name}" (ID: ${localShowId})`,
      "updateShowMetadata",
      error,
    );
  }
}

export function setFavorite(showId: number, isFavorite: boolean) {
  db.runSync(`UPDATE tracked_shows SET is_favorite = ? WHERE id = ?`, [
    isFavorite ? 1 : 0,
    showId,
  ]);
}

/** Forgets which TVmaze version is stored, so the next sync re-fetches it. */
export function markShowStale(showId: number) {
  db.runSync(`UPDATE tracked_shows SET tvmaze_updated = NULL WHERE id = ?`, [
    showId,
  ]);
}

export type ShowArtwork = Pick<
  ShowMetadata,
  "tmdb_id" | "poster_url" | "backdrop_url"
>;

/** Replaces the default artwork, leaving the rest of the show as synced. */
export function setShowArtwork(showId: number, artwork: ShowArtwork) {
  db.runSync(
    `UPDATE tracked_shows
     SET tmdb_id = ?, poster_url = ?, backdrop_url = ?
     WHERE id = ?`,
    [artwork.tmdb_id, artwork.poster_url, artwork.backdrop_url, showId],
  );
}

/** The synced artwork, without the user's picks applied over it. */
export function getDefaultArtwork(showId: number): ShowArtwork {
  const row = db.getFirstSync<ShowArtwork>(
    `SELECT tmdb_id, poster_url, backdrop_url FROM tracked_shows WHERE id = ?`,
    [showId],
  );
  if (!row) throw new ShowNotFoundError(showId, "id");
  return row;
}

/** Picks a poster or header for the show; null goes back to the default. */
export function setCustomArtwork(
  showId: number,
  kind: ArtworkKind,
  url: string | null,
) {
  const column =
    kind === "poster" ? "custom_poster_url" : "custom_backdrop_url";
  db.runSync(`UPDATE tracked_shows SET ${column} = ? WHERE id = ?`, [
    url,
    showId,
  ]);
}

export function setMarkPrevious(
  showId: number,
  choice: MarkPreviousChoice | null,
) {
  db.runSync(`UPDATE tracked_shows SET mark_previous = ? WHERE id = ?`, [
    choice,
    showId,
  ]);
}

export function setMarkedEnded(showId: number, marked: boolean) {
  db.runSync(`UPDATE tracked_shows SET marked_ended = ? WHERE id = ?`, [
    marked ? 1 : 0,
    showId,
  ]);
}

/**
 * Clears "ended" marks TVmaze now agrees with — they'd otherwise outlive the
 * point where the user can unmark them, as the show reads "Ended" either way.
 */
export function clearSettledEndedMarks() {
  db.runSync(
    `UPDATE tracked_shows SET marked_ended = 0
     WHERE marked_ended = 1 AND status = 'Ended'`,
  );
}

export type ArtworkRefreshCandidate = ShowArtwork &
  Pick<
    TrackedShow,
    "id" | "tvmaze_id" | "name" | "status" | "tracking_state"
  > & {
    in_list: 0 | 1;
  };

/**
 * Every show with its default artwork and TVmaze's own status — neither the
 * user's picks nor their "ended" mark applied, unlike the other readers.
 */
export function getArtworkRefreshCandidates(): ArtworkRefreshCandidate[] {
  return db.getAllSync<ArtworkRefreshCandidate>(
    `
    SELECT id, tvmaze_id, tmdb_id, name, status, tracking_state,
      poster_url, backdrop_url,
      EXISTS (SELECT 1 FROM list_shows WHERE show_id = tracked_shows.id)
        AS in_list
    FROM tracked_shows
    `,
  );
}

export function setTrackingState(showId: number, state: TrackingState) {
  db.runSync(`UPDATE tracked_shows SET tracking_state = ? WHERE id = ?`, [
    state,
    showId,
  ]);
}

export function updateNotes(showId: number, notes: string | null) {
  db.runSync(`UPDATE tracked_shows SET notes = ? WHERE id = ?`, [
    notes,
    showId,
  ]);
}

export function removeFromLibrary(showId: number) {
  setTrackingState(showId, "not_tracking");
  deleteShowIfUnused(showId);
}

/**
 * Deletes a show nothing needs any more: not tracked, never watched, and in
 * no list. Its cached episodes go with it.
 */
export function deleteShowIfUnused(showId: number) {
  db.runSync(
    `
    DELETE FROM tracked_shows
    WHERE id = ?
      AND tracking_state = 'not_tracking'
      AND NOT EXISTS (SELECT 1 FROM watch_events WHERE show_id = ?)
      AND NOT EXISTS (SELECT 1 FROM list_shows WHERE show_id = ?)
    `,
    [showId, showId, showId],
  );
}

/**
 * The show's ID, saving it first as not tracked if it isn't stored yet — for
 * adding a show to a list. Only the show is saved, not its episodes.
 */
export function saveShowForList(data: ShowMetadata): number {
  return (
    getShowByTvmazeId(data.tvmaze_id)?.id ??
    upsertShowFromApi(data, "not_tracking")
  );
}

/** Not tracked and never watched — a show that's only kept for a list. */
export function isListOnly(show: TrackedShow) {
  if (show.tracking_state !== "not_tracking") return false;
  const watched = db.getFirstSync(
    `SELECT 1 FROM watch_events WHERE show_id = ? LIMIT 1`,
    [show.id],
  );
  return !watched;
}

export function getShowsInList(listId: number): TrackedShow[] {
  const rows = db.getAllSync<TrackedShowRow>(
    `
    SELECT tracked_shows.* FROM list_shows
    JOIN tracked_shows ON tracked_shows.id = list_shows.show_id
    WHERE list_shows.list_id = ?
    ORDER BY list_shows.position
    `,
    [listId],
  );
  return rows.map(fromRow);
}

/** Sets the show's first/last watch dates from its watches, or clears them. */
export function recomputeWatchDates(showId: number) {
  db.runSync(
    `
    UPDATE tracked_shows SET
      first_watch_date = (SELECT MIN(watch_date) FROM watch_events WHERE show_id = ?),
      last_watch_date = (SELECT MAX(watch_date) FROM watch_events WHERE show_id = ?)
    WHERE id = ?
    `,
    [showId, showId, showId],
  );
}

export function updateWatchDates(showId: number, watchDate: string) {
  db.runSync(
    `
    UPDATE tracked_shows
    SET
      last_watch_date = ?,
      first_watch_date = COALESCE(first_watch_date, ?)
    WHERE id = ?
    `,
    [watchDate, watchDate, showId],
  );
}
