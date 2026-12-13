import { useCallback, useRef, useState } from "react";
import { type Table, useLiveReload } from "./use-live-reload";

/**
 * What `read` returns, kept current: read during the first render — so the
 * screen starts with its data, not a spinner — then again whenever the
 * screen comes back into focus, or one of `tables` changes while it's
 * focused (see useLiveReload). Also returns a function to read again now,
 * e.g. right after an action, rather than a moment later.
 *
 * `read` should be stable (a module function, or useCallback): a new one
 * runs straight away, as with useLiveReload.
 */
export function useLiveQuery<T>(
  read: () => T,
  tables: readonly Table[],
): [T, () => void] {
  const [data, setData] = useState(read);
  const reload = useCallback(() => setData(read()), [read]);

  // The first focus comes straight after the first render's read.
  const fresh = useRef(true);
  useLiveReload(
    useCallback(() => {
      if (fresh.current) fresh.current = false;
      else reload();
    }, [reload]),
    tables,
  );

  return [data, reload];
}
