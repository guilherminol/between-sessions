import { useEffect, useState } from 'react';

/**
 * Returns `value` once it has stopped changing for `delayMs`: only the last value inside the
 * window is emitted, intermediate ones are dropped, and a value that comes back to the current one
 * before the delay cancels the pending change. The current value is returned at once, so nothing
 * is delayed on mount. Values are compared with `Object.is` unless `isEqual` says otherwise —
 * give it a value comparison for multi-field values that arrive as fresh objects.
 */
export function useDebouncedValue<T>(
  value: T,
  delayMs: number,
  isEqual: (a: T, b: T) => boolean = Object.is,
): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    if (isEqual(debounced, value)) return;
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs, debounced, isEqual]);

  return debounced;
}
