import { useEffect, useState } from 'react';

const supported = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function';

/**
 * True while the CSS media query matches, updated when the window is resized. Without
 * matchMedia (tests, old browsers) it reports false, i.e. the phone-first layout.
 */
export function useMediaQuery(query) {
  const [matches, setMatches] = useState(() => supported() && window.matchMedia(query).matches);
  useEffect(() => {
    if (!supported()) return undefined;
    const list = window.matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return matches;
}

/** The desktop breakpoint used across the CSS (`lg`). */
export const DESKTOP_QUERY = '(min-width: 1051px)';
