import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Loads data with explicit loading / error / loaded state.
 *
 * - `fetcher` and `fallback` may be inline values: the latest fetcher is held in a ref and the
 *   fallback is read once, so neither can cause a render loop. To refetch with different inputs,
 *   change `resetKey` or call `retry()`.
 * - `enabled: false` pauses fetching and clears the data (used while signed out).
 * - `resetKey` clears the data and reloads when it changes (used when the signed-in user changes),
 *   so one person's data is never shown to the next.
 * - A response that arrives after a newer request, or after unmount, is ignored.
 * - If a later refresh fails, the data already on screen is kept and `error` is set.
 */
export function useFetch(fetcher, fallback = null, { enabled = true, resetKey } = {}) {
  const fallbackRef = useRef(fallback);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const latestRequest = useRef(0);
  const [state, setState] = useState({
    data: fallback,
    loading: enabled,
    loaded: false,
    error: '',
  });

  const load = useCallback(async () => {
    const request = ++latestRequest.current;
    setState((s) => ({ ...s, loading: true, error: '' }));
    try {
      const data = await fetcherRef.current();
      if (request === latestRequest.current)
        setState({ data, loading: false, loaded: true, error: '' });
    } catch (error) {
      if (request === latestRequest.current)
        setState((s) => ({ ...s, loading: false, error: error.message || 'Request failed.' }));
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      latestRequest.current += 1;
      setState({ data: fallbackRef.current, loading: false, loaded: false, error: '' });
      return undefined;
    }
    setState({ data: fallbackRef.current, loading: true, loaded: false, error: '' });
    load();
    return () => {
      latestRequest.current += 1;
    };
  }, [enabled, load, resetKey]);

  const setData = useCallback(
    (update) =>
      setState((s) => ({ ...s, data: typeof update === 'function' ? update(s.data) : update })),
    [],
  );

  return { ...state, retry: load, setData };
}
