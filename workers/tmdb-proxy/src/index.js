/**
 * Bingelog's TMDB proxy. The app's TMDB requests come here rather than going
 * to TMDB with a token built into the app, where anyone could pull it out.
 * The token lives only in this Worker, as the secret TMDB_READ_TOKEN.
 *
 * It answers exactly the three requests the app makes, with only the fields
 * the app reads, so it's no use as a general TMDB key. Each IP is loosely
 * rate limited, and Workers Cache keeps every answer for a day (see
 * wrangler.jsonc), so most requests never run this code or reach TMDB.
 *
 *   Deploy:     npx wrangler deploy
 *   Set token:  npx wrangler secret put TMDB_READ_TOKEN
 */

const TMDB_BASE = "https://api.themoviedb.org/3";

const CACHE_FOR_SECONDS = 24 * 60 * 60;

/** How long a rate-limited client should wait: the limiter's period. */
const RETRY_AFTER_SECONDS = 10;

export default {
  async fetch(request, env) {
    if (request.method !== "GET") return error(405);

    const target = route(new URL(request.url));
    if (!target) return error(404);

    const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
    const { success } = await env.RATE_LIMITER.limit({ key: ip });
    if (!success) return error(429, RETRY_AFTER_SECONDS);

    const res = await fetch(`${TMDB_BASE}${target.path}`, {
      headers: {
        Authorization: `Bearer ${env.TMDB_READ_TOKEN}`,
        Accept: "application/json",
      },
    });

    // An unknown show and TMDB's own rate limit mean something to the app;
    // anything else TMDB fails with is this proxy's problem.
    if (res.status === 404) return error(404);
    if (res.status === 429) {
      const retryAfter = Number(res.headers.get("Retry-After"));
      return error(429, retryAfter > 0 ? retryAfter : RETRY_AFTER_SECONDS);
    }
    if (!res.ok) return error(502);

    return Response.json(target.pick(await res.json()), {
      headers: { "Cache-Control": `public, max-age=${CACHE_FOR_SECONDS}` },
    });
  },
};

/**
 * The TMDB path for one of the app's requests, and the part of TMDB's answer
 * it reads. Null for anything else. The query must match exactly, so each
 * answer has one URL and one cache entry.
 */
function route({ pathname, searchParams }) {
  const queryIs = (expected) =>
    searchParams.toString() === new URLSearchParams(expected).toString();
  let match;

  // A show's TMDB ID, from its IMDb ID (tt…) or TheTVDB ID (digits).
  if ((match = pathname.match(/^\/find\/(tt\d+|\d+)$/))) {
    const source = match[1].startsWith("tt") ? "imdb_id" : "tvdb_id";
    if (!queryIs({ external_source: source })) return null;
    return {
      path: `${pathname}?external_source=${source}`,
      pick: ({ tv_results }) => ({
        tv_results: tv_results.map(({ id }) => ({ id })),
      }),
    };
  }

  // A show's main poster and backdrop.
  if (/^\/tv\/\d+$/.test(pathname)) {
    if (!queryIs({})) return null;
    return {
      path: pathname,
      pick: ({ poster_path, backdrop_path }) => ({
        poster_path,
        backdrop_path,
      }),
    };
  }

  // Every English or textless poster and backdrop, for the artwork picker.
  if (/^\/tv\/\d+\/images$/.test(pathname)) {
    if (!queryIs({ include_image_language: "en,null" })) return null;
    const filePaths = (images) =>
      images.map(({ file_path }) => ({ file_path }));
    return {
      path: `${pathname}?include_image_language=en,null`,
      pick: ({ posters, backdrops }) => ({
        posters: filePaths(posters),
        backdrops: filePaths(backdrops),
      }),
    };
  }

  return null;
}

/** An empty error response, never cached. */
function error(status, retryAfterSeconds) {
  const headers = { "Cache-Control": "no-store" };
  if (retryAfterSeconds) headers["Retry-After"] = String(retryAfterSeconds);
  return new Response(null, { status, headers });
}
