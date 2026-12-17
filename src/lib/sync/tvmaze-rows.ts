import { localDayKey, todayKey } from "../airing";
import type { TvmazeEpisode, TvmazeShowWithEmbeds } from "../api/types/tvmaze";
import { type Episode, SPECIALS_SEASON } from "../database/episodeCache";
import type { ShowArtwork, ShowMetadata } from "../database/trackedShow";

/** TVmaze's shows and episodes, as the rows the database keeps. */

type EpisodeRow = Omit<Episode, "id" | "show_id">;

/**
 * TVmaze puts specials in whichever season they aired during, with no
 * episode number. They're refiled as season 0, numbered in air order, so
 * the rest of the app can keep treating specials as their own season.
 * Watch events follow their episode by TVmaze ID, so a new special shifting
 * the numbering can't misattribute a watch (see updateWatchEventEpisodeNumbers).
 */
export function toEpisodeRows(
  show: TvmazeShowWithEmbeds,
  episodes: TvmazeEpisode[],
): EpisodeRow[] {
  const seasonNames = new Map(
    show._embedded.seasons.map((s) => [s.number, s.name || null]),
  );

  const toRow = (
    ep: TvmazeEpisode,
    seasonNumber: number,
    episodeNumber: number,
    seasonName: string | null,
  ): EpisodeRow => ({
    tvmaze_id: ep.id,
    season_number: seasonNumber,
    season_name: seasonName,
    episode_number: episodeNumber,
    name: ep.name,
    airs_at: toAirsAt(ep),
    image_url: ep.image?.medium ?? null,
    runtime: ep.runtime,
  });

  const regular = episodes
    .filter((ep) => ep.number !== null)
    .map((ep) =>
      toRow(ep, ep.season, ep.number!, seasonNames.get(ep.season) ?? null),
    );

  const specials = episodes
    .filter((ep) => ep.number === null)
    .map((ep, i) => toRow(ep, SPECIALS_SEASON, i + 1, "Specials"));

  return [...regular, ...specials];
}

/**
 * The exact moment when TVmaze knows the air time. Without one, its
 * `airstamp` is a made-up time of day, so only the date is kept.
 */
function toAirsAt(ep: TvmazeEpisode): string | null {
  if (!ep.airdate) return null;
  if (!ep.airtime || !ep.airstamp) return ep.airdate;
  return ep.airstamp;
}

export function toShowMetadata(
  show: TvmazeShowWithEmbeds,
  episodes: EpisodeRow[],
  artwork: ShowArtwork,
): ShowMetadata {
  const regular = episodes.filter((ep) => ep.season_number !== SPECIALS_SEASON);
  const channel = show.network ?? show.webChannel;

  // TVmaze only sets `ended` for shows it considers over. Without it, the
  // newest aired episode stands in, so a show the user marks as ended still
  // gets an end year.
  const today = todayKey();
  const lastAiredDay = regular
    .map((ep) => (ep.airs_at ? localDayKey(ep.airs_at) : null))
    .filter((day): day is string => day !== null && day <= today)
    .reduce<string | null>(
      (latest, day) => (!latest || day > latest ? day : latest),
      null,
    );

  return {
    tvmaze_id: show.id,
    ...artwork,
    name: show.name,
    status: show.status,
    // Every season TVmaze lists — an announced one counts before its episodes
    // exist, so a renewal shows up here (and clears an "ended" mark).
    number_of_seasons: show._embedded.seasons.length,
    number_of_episodes: regular.length,
    first_air_date: show.premiered,
    last_air_date: show.ended ?? lastAiredDay,
    networks: channel ? [channel.name] : [],
    tvmaze_updated: show.updated,
  };
}
