"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Runs `load` whenever `key` changes, every `everyMs`, and on `reload()`. A null key means
 * "nothing to load". Keeps the last good data on errors; data for an old key is never shown.
 */
export function usePoll<T>(key: string | null, load: () => Promise<T>, everyMs = 15_000) {
  const [state, setState] = useState<{ key: string | null; data: T | null; error: string | null }>({ key: null, data: null, error: null });
  const loadRef = useRef(load);
  const keyRef = useRef(key);
  useLayoutEffect(() => {
    loadRef.current = load;
    keyRef.current = key;
  });
  const run = useRef(0);

  const reload = useCallback(async () => {
    const k = keyRef.current;
    if (k === null) return;
    const id = ++run.current;
    try {
      const data = await loadRef.current();
      if (id === run.current) setState({ key: k, data, error: null });
    } catch (e) {
      const error = (e as Error).message;
      if (id === run.current) setState((s) => ({ key: k, data: s.key === k ? s.data : null, error }));
    }
  }, []);

  useEffect(() => {
    run.current++; // drop answers still in flight for the previous key
    if (key === null) return;
    reload();
    const t = setInterval(reload, everyMs);
    return () => clearInterval(t);
  }, [key, everyMs, reload]);

  const fresh = state.key === key;
  return { data: fresh ? state.data : null, error: fresh ? state.error : null, reload };
}
