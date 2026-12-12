import { db } from "./db";
import { deleteShowIfUnused } from "./trackedShow";

export type List = {
  id: number;
  title: string;
  description: string | null;
  created_at: string;
  updated_at: string;
};

export type ListSummary = List & {
  show_count: number;
  /** The first few shows' posters, in list order — for the list's preview. */
  posters: string[];
};

const PREVIEW_POSTERS = 3;

/** Every change to a list — its shows or its details — counts as an update. */
function touch(listId: number) {
  db.runSync(`UPDATE lists SET updated_at = ? WHERE id = ?`, [
    new Date().toISOString(),
    listId,
  ]);
}

export function getAllLists(): ListSummary[] {
  const lists = db.getAllSync<List & { show_count: number }>(
    `
    SELECT lists.*, COUNT(list_shows.show_id) AS show_count
    FROM lists
    LEFT JOIN list_shows ON list_shows.list_id = lists.id
    GROUP BY lists.id
    ORDER BY lists.updated_at DESC
    `,
  );

  return lists.map((list) => ({
    ...list,
    posters: db
      .getAllSync<{ url: string }>(
        `
        SELECT COALESCE(s.custom_poster_url, s.poster_url) AS url
        FROM list_shows
        JOIN tracked_shows s ON s.id = list_shows.show_id
        WHERE list_shows.list_id = ?
          AND COALESCE(s.custom_poster_url, s.poster_url) IS NOT NULL
        ORDER BY list_shows.position
        LIMIT ?
        `,
        [list.id, PREVIEW_POSTERS],
      )
      .map((row) => row.url),
  }));
}

export function getList(listId: number): List | null {
  return db.getFirstSync<List>(`SELECT * FROM lists WHERE id = ?`, [listId]);
}

/** IDs of the lists a show is in. */
export function getListIdsForShow(showId: number): number[] {
  return db
    .getAllSync<{ list_id: number }>(
      `SELECT list_id FROM list_shows WHERE show_id = ?`,
      [showId],
    )
    .map((row) => row.list_id);
}

export function createList(title: string, description: string | null) {
  const now = new Date().toISOString();
  const res = db.runSync(
    `INSERT INTO lists (title, description, created_at, updated_at)
     VALUES (?, ?, ?, ?)`,
    [title, description, now, now],
  );
  return res.lastInsertRowId;
}

export function updateList(
  listId: number,
  title: string,
  description: string | null,
) {
  db.runSync(`UPDATE lists SET title = ?, description = ? WHERE id = ?`, [
    title,
    description,
    listId,
  ]);
  touch(listId);
}

/** Deletes the list, and any shows that were only kept for it. */
export function deleteList(listId: number) {
  const showIds = db
    .getAllSync<{ show_id: number }>(
      `SELECT show_id FROM list_shows WHERE list_id = ?`,
      [listId],
    )
    .map((row) => row.show_id);

  db.withTransactionSync(() => {
    db.runSync(`DELETE FROM lists WHERE id = ?`, [listId]);
    showIds.forEach(deleteShowIfUnused);
  });
}

/** Adds the show at the end of the list. */
export function addShowToList(listId: number, showId: number) {
  db.runSync(
    `
    INSERT OR IGNORE INTO list_shows (list_id, show_id, position)
    SELECT ?, ?, COALESCE(MAX(position), -1) + 1
    FROM list_shows WHERE list_id = ?
    `,
    [listId, showId, listId],
  );
  touch(listId);
}

/** Removes the show from the list, and deletes it if nothing else needs it. */
export function removeShowFromList(listId: number, showId: number) {
  db.withTransactionSync(() => {
    db.runSync(`DELETE FROM list_shows WHERE list_id = ? AND show_id = ?`, [
      listId,
      showId,
    ]);
    deleteShowIfUnused(showId);
    touch(listId);
  });
}

export function reorderList(listId: number, orderedShowIds: number[]) {
  db.withTransactionSync(() => {
    orderedShowIds.forEach((showId, position) => {
      db.runSync(
        `UPDATE list_shows SET position = ? WHERE list_id = ? AND show_id = ?`,
        [position, listId, showId],
      );
    });
    touch(listId);
  });
}
