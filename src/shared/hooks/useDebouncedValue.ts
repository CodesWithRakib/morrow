import { useEffect, useState } from 'react';

/**
 * Debounces rapidly changing values (e.g., search inputs) so SQLite queries
 * and list re-renders only run after the user pauses typing.
 */
export function useDebouncedValue<T>(value: T, delayMs: number = 180): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), Math.max(0, delayMs));
    return () => clearTimeout(timer);
  }, [value, delayMs]);

  return delayMs <= 0 ? value : debounced;
}
