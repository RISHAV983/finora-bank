import { useEffect, useRef } from 'react';
import { money } from './format';

/** Validates a money amount typed by the user. Returns an error message or ''. */
export function amountError(raw, available) {
  const value = raw.trim();
  if (!value) return 'Enter an amount';
  if (!/^\d*\.?\d+$/.test(value) || Number(value) <= 0)
    return 'Enter a valid amount, like 25 or 12.50';
  if (!/^\d*(?:\.\d{1,2})?$/.test(value)) return 'Use up to two decimal places';
  if (available !== undefined && Number(value) > available)
    return `You have ${money(available)} available`;
  return '';
}

/**
 * Moves keyboard focus to the returned ref whenever `key` changes. Compares with the previous
 * value (not a "first render" flag) so React StrictMode's double-run on mount cannot trigger it.
 */
export function useFocusOnChange(key) {
  const ref = useRef(null);
  const previous = useRef(key);
  useEffect(() => {
    if (previous.current === key) return;
    previous.current = key;
    ref.current?.focus();
  }, [key]);
  return ref;
}
