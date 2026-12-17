import { findTmdbId, getTmdbImages } from "./api/tmdb";
import { getShow } from "./api/tvmaze";
import type { TvmazeShowWithEmbeds } from "./api/types/tvmaze";
import type { ArtworkKind, TrackedShow } from "./database/trackedShow";
import { tmdbImageUrl } from "./images";

/**
 * The images a show's poster or header can be chosen from: TMDB's, or
 * TVmaze's when TMDB has none for the show. Without a stored TMDB ID — the
 * show's last lookup failed — it's looked up again here. TMDB images are
 * stored at full size and resized wherever they're drawn; TVmaze posters at
 * their medium size, backgrounds at the only one.
 */
export async function getArtworkOptions(
  show: Pick<TrackedShow, "name" | "tmdb_id" | "tvmaze_id">,
  kind: ArtworkKind,
): Promise<string[]> {
  let tvmaze: TvmazeShowWithEmbeds | null = null;

  try {
    let tmdbId = show.tmdb_id;
    if (tmdbId === null) {
      tvmaze = await getShow(show.tvmaze_id);
      tmdbId = await findTmdbId(tvmaze.externals);
    }
    if (tmdbId !== null) {
      const images = await getTmdbImages(tmdbId);
      const list = kind === "poster" ? images.posters : images.backdrops;
      if (list.length > 0) {
        return list.map((img) => tmdbImageUrl(img.file_path));
      }
    }
  } catch (error) {
    console.warn(`TMDB images unavailable for ${show.name}:`, error);
  }

  tvmaze ??= await getShow(show.tvmaze_id);
  const type = kind === "poster" ? "poster" : "background";
  return tvmaze._embedded.images
    .filter((img) => img.type === type)
    .map((img) => (img.resolutions.medium ?? img.resolutions.original).url);
}
