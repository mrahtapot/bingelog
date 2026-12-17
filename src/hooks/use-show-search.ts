import { searchShows } from "@/src/lib/api/tvmaze";
import type { TvmazeShow } from "@/src/lib/api/types/tvmaze";
import { useEffect, useState } from "react";

/** How long typing has to pause before a search goes out. */
const DEBOUNCE_MS = 400;

/**
 * TVmaze's shows for `query`, searched once typing pauses. Only the latest
 * query's answer is used — a slower answer to an earlier one is dropped, so
 * it can't replace newer results. `results` is null while the query is empty
 * or its search failed.
 */
export function useShowSearch(query: string) {
  const [results, setResults] = useState<TvmazeShow[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const q = query.trim();

  // Emptying the query clears the last answer. Done while rendering, so the
  // old results don't show for another frame.
  if (!q && (results !== null || searching || error !== null)) {
    setResults(null);
    setSearching(false);
    setError(null);
  }

  useEffect(() => {
    if (!q) return;

    let latest = true;
    const timer = setTimeout(async () => {
      setSearching(true);
      setError(null);
      try {
        const found = await searchShows(q);
        if (latest) setResults(found.map((result) => result.show));
      } catch {
        if (latest) {
          setResults(null);
          setError("Search failed. Check your connection and try again.");
        }
      } finally {
        if (latest) setSearching(false);
      }
    }, DEBOUNCE_MS);

    return () => {
      latest = false;
      clearTimeout(timer);
    };
  }, [q]);

  return { results, searching, error };
}
