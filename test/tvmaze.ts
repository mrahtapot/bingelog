import type {
  TvmazeEpisode,
  TvmazeShowWithEmbeds,
} from "../src/lib/api/types/tvmaze";

/** What TVmaze would answer for a show, with a season per `seasons`. */
export function tvmazeShow(
  id: number,
  {
    seasons = 1,
    ...overrides
  }: Partial<TvmazeShowWithEmbeds> & { seasons?: number } = {},
): TvmazeShowWithEmbeds {
  return {
    id,
    name: `Show ${id}`,
    status: "Running",
    premiered: "2020-01-01",
    ended: null,
    image: {
      medium: `https://tvmaze.test/${id}/medium.jpg`,
      original: `https://tvmaze.test/${id}/original.jpg`,
    },
    network: { id: 1, name: "HBO" },
    webChannel: null,
    externals: { imdb: `tt${id}`, thetvdb: null },
    updated: 100,
    _embedded: {
      seasons: Array.from({ length: seasons }, (_, i) => ({
        id: i + 1,
        number: i + 1,
        name: "",
        image: null,
      })),
      images: [],
    },
    ...overrides,
  };
}

/** One of a show's episodes, airing (date only) on `airdate`. */
export function tvmazeEpisode(
  id: number,
  season: number,
  number: number,
  airdate = "2020-01-01",
): TvmazeEpisode {
  return {
    id,
    name: `Episode ${number}`,
    season,
    number,
    type: "regular",
    airdate,
    airtime: "",
    airstamp: null,
    runtime: 30,
    image: null,
  };
}
