import { ApiError } from "../errors";
import {
  TvmazeEpisode,
  TvmazeSearchResult,
  TvmazeShowWithEmbeds,
  TvmazeUpdates,
} from "./types/tvmaze";

const TVMAZE_BASE = "https://api.tvmaze.com";

/**
 * TVmaze allows at least 20 calls per 10 seconds per IP. Spacing every request
 * this far apart keeps a full sync of a large library under that.
 */
const MIN_REQUEST_INTERVAL_MS = 500;
/** On a 429, TVmaze asks clients to back off for a few seconds and retry. */
const RATE_LIMIT_BACKOFF_MS = 3000;
const MAX_RATE_LIMIT_RETRIES = 3;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Every request chains onto this, so calls from sync, the show screen and
// search all share one queue and one spacing.
let queue: Promise<unknown> = Promise.resolve();
let lastRequestAt = 0;

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    const delay = lastRequestAt + MIN_REQUEST_INTERVAL_MS - Date.now();
    if (delay > 0) await wait(delay);
    lastRequestAt = Date.now();
    return task();
  });
  // A failed request mustn't break the chain for the ones behind it.
  queue = run.catch(() => {});
  return run;
}

async function tvmazeFetch<T>(
  path: string,
  params: Record<string, any> = {},
): Promise<T> {
  const url = new URL(`${TVMAZE_BASE}${path}`);

  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null) url.searchParams.append(k, String(v));
  });

  for (let attempt = 0; ; attempt++) {
    const res = await enqueue(() =>
      fetch(url.toString(), { headers: { Accept: "application/json" } }),
    );

    if (res.status === 429 && attempt < MAX_RATE_LIMIT_RETRIES) {
      const retryAfter = Number(res.headers.get("Retry-After"));
      await wait(retryAfter > 0 ? retryAfter * 1000 : RATE_LIMIT_BACKOFF_MS);
      continue;
    }

    if (!res.ok)
      throw new ApiError(`TVmaze request failed`, "tvmaze", res.status);

    return res.json() as Promise<T>;
  }
}

// -----------------------------
// Search shows by name
// -----------------------------
export async function searchShows(query: string) {
  return tvmazeFetch<TvmazeSearchResult[]>("/search/shows", { q: query });
}

// -----------------------------
// Show details, with its seasons (for names) and images (for the backdrop)
// -----------------------------
export async function getShow(tvmazeId: number) {
  return tvmazeFetch<TvmazeShowWithEmbeds>(
    `/shows/${tvmazeId}?embed[]=seasons&embed[]=images`,
  );
}

// -----------------------------
// Every episode, specials included
// -----------------------------
export async function getEpisodes(tvmazeId: number) {
  return tvmazeFetch<TvmazeEpisode[]>(`/shows/${tvmazeId}/episodes`, {
    specials: 1,
  });
}

// -----------------------------
// TVmaze ID for a TheTVDB show ID, or null when TVmaze doesn't know it
// -----------------------------
export async function lookupShowIdByTvdb(tvdbId: number) {
  try {
    const show = await tvmazeFetch<{ id: number }>("/lookup/shows", {
      thetvdb: tvdbId,
    });
    return show.id;
  } catch (error) {
    if (error instanceof ApiError && error.statusCode === 404) return null;
    throw error;
  }
}

// -----------------------------
// Shows changed within the window, keyed by TVmaze ID
// -----------------------------
export async function getUpdates(since: "day" | "week" | "month") {
  return tvmazeFetch<TvmazeUpdates>("/updates/shows", { since });
}
