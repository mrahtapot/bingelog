/**
 * Show artwork is stored as a full-size TMDB URL; each screen asks for the
 * width it actually draws, so a 120pt thumbnail doesn't download a 4K image.
 * TVmaze URLs (the fallback for shows TMDB doesn't have) come in fixed sizes
 * and pass through unchanged.
 */

const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/";

/** TMDB widths, chosen for how big each place draws the image at 3×. */
export const IMAGE_SIZE = {
  /** Library posters, ~86pt wide. */
  poster: "w185",
  /** Watch Next / Upcoming card thumbnails, 120×70pt. */
  backdropCard: "w300",
  /** The full-width header on a show's page. */
  backdropHeader: "w1280",
} as const;

type ImageSize = (typeof IMAGE_SIZE)[keyof typeof IMAGE_SIZE];

/** How a TMDB image path is stored: the original, resized at display time. */
export function tmdbImageUrl(path: string): string {
  return `${TMDB_IMAGE_BASE}original${path}`;
}

export function sizedImage(url: string, size: ImageSize): string;
export function sizedImage(url: string | null, size: ImageSize): string | null;
export function sizedImage(url: string | null, size: ImageSize) {
  if (!url?.startsWith(TMDB_IMAGE_BASE)) return url;
  const path = url.slice(url.indexOf("/", TMDB_IMAGE_BASE.length));
  return `${TMDB_IMAGE_BASE}${size}${path}`;
}
