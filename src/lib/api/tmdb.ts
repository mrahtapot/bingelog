import { ApiError } from "../errors";

/**
 * TMDB is used for artwork only — it has far more posters and backdrops than
 * TVmaze, and serves each at several fixed widths (see images.ts). Everything
 * else comes from TVmaze.
 *
 * Requests go through Bingelog's own proxy (workers/tmdb-proxy), which holds
 * the TMDB token: anything built into the app can be pulled out of it. The
 * proxy answers only the requests below, with only the fields typed here.
 */

const TMDB_PROXY = "https://bingelog-tmdb.mrahtapot.workers.dev";

/** The proxy limits each device; on a 429 it says how long to wait. */
const RATE_LIMIT_BACKOFF_MS = 10_000;
const MAX_RATE_LIMIT_RETRIES = 3;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export type TmdbImage = { file_path: string };

export type TmdbShowArtwork = {
  poster_path: string | null;
  backdrop_path: string | null;
};

export type TmdbImages = { posters: TmdbImage[]; backdrops: TmdbImage[] };

async function tmdbFetch<T>(
  path: string,
  params: Record<string, string>,
): Promise<T> {
  const url = new URL(`${TMDB_PROXY}${path}`);
  Object.entries(params).forEach(([k, v]) => url.searchParams.append(k, v));

  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url.toString(), {
      headers: { Accept: "application/json" },
    });

    if (res.status === 429 && attempt < MAX_RATE_LIMIT_RETRIES) {
      const retryAfter = Number(res.headers.get("Retry-After"));
      await wait(retryAfter > 0 ? retryAfter * 1000 : RATE_LIMIT_BACKOFF_MS);
      continue;
    }

    if (!res.ok) throw new ApiError("TMDB request failed", "tmdb", res.status);

    return res.json() as Promise<T>;
  }
}

// -----------------------------
// TMDB ID for a show, from the IDs TVmaze lists for it
// -----------------------------
export async function findTmdbId(externals: {
  imdb: string | null;
  thetvdb: number | null;
}): Promise<number | null> {
  const lookups: { id: string; source: string }[] = [];
  if (externals.imdb) lookups.push({ id: externals.imdb, source: "imdb_id" });
  if (externals.thetvdb) {
    lookups.push({ id: String(externals.thetvdb), source: "tvdb_id" });
  }

  for (const { id, source } of lookups) {
    const data = await tmdbFetch<{ tv_results: { id: number }[] }>(
      `/find/${id}`,
      { external_source: source },
    );
    if (data.tv_results.length > 0) return data.tv_results[0].id;
  }
  return null;
}

// -----------------------------
// A show's main poster and backdrop — null when TMDB has no show by this ID
// (any more: entries do get merged or removed)
// -----------------------------
export async function getTmdbArtwork(
  tmdbId: number,
): Promise<TmdbShowArtwork | null> {
  try {
    return await tmdbFetch<TmdbShowArtwork>(`/tv/${tmdbId}`, {});
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 404) return null;
    throw error;
  }
}

// -----------------------------
// Every poster and backdrop, for the artwork picker
// -----------------------------
export async function getTmdbImages(tmdbId: number) {
  return tmdbFetch<TmdbImages>(`/tv/${tmdbId}/images`, {
    // English artwork, plus textless — the rest would be unreadable here.
    include_image_language: "en,null",
  });
}
