import type { ShowStatus } from "../../database/trackedShow";

export type TvmazeImage = {
  medium: string;
  original: string;
} | null;

type TvmazeChannel = {
  id: number;
  name: string;
} | null;

export type TvmazeShow = {
  id: number;
  name: string;
  status: ShowStatus;
  premiered: string | null;
  ended: string | null;
  image: TvmazeImage;
  network: TvmazeChannel;
  webChannel: TvmazeChannel;
  /** The show's IDs elsewhere — used to find it on TMDB for artwork. */
  externals: { imdb: string | null; thetvdb: number | null };
  /** Unix seconds. Bumped whenever the show or any of its episodes change. */
  updated: number;
};

export type TvmazeSeason = {
  id: number;
  number: number;
  /** Usually an empty string — only set for seasons with a real title. */
  name: string;
  /** The season's own poster, when it has one. */
  image: TvmazeImage;
};

export type TvmazeShowImage = {
  id: number;
  type: "poster" | "background" | "banner" | "typography" | null;
  main: boolean;
  resolutions: Record<string, { url: string; width: number; height: number }>;
};

export type TvmazeShowWithEmbeds = TvmazeShow & {
  _embedded: {
    seasons: TvmazeSeason[];
    images: TvmazeShowImage[];
  };
};

export type TvmazeEpisode = {
  id: number;
  name: string | null;
  season: number;
  /** Null for specials. */
  number: number | null;
  type: "regular" | "significant_special" | "insignificant_special";
  /** `YYYY-MM-DD` in the network's timezone. */
  airdate: string;
  /** `HH:MM` in the network's timezone, or "" when unknown. */
  airtime: string;
  /** ISO timestamp. Made up (a fixed time of day) when `airtime` is "". */
  airstamp: string | null;
  runtime: number | null;
  image: TvmazeImage;
};

export type TvmazeSearchResult = {
  score: number;
  show: TvmazeShow;
};

/** `{ tvmazeShowId: updatedUnixSeconds }` */
export type TvmazeUpdates = Record<string, number>;
