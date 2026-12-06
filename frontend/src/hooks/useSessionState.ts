import { useCallback, useState } from "react";

/**
 * useState that persists its value to sessionStorage, so page state
 * (open dialogs, selected records, tabs, expanded rows) survives a reload.
 * sessionStorage is per-tab and clears when the tab closes.
 */
export function useSessionState<T>(key: string, initial: T) {
  const storageKey = `ui:${key}`;
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = sessionStorage.getItem(storageKey);
      return raw !== null ? (JSON.parse(raw) as T) : initial;
    } catch {
      return initial;
    }
  });

  const set = useCallback(
    (next: T | ((prev: T) => T)) => {
      setValue((prev) => {
        const resolved = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
        try {
          sessionStorage.setItem(storageKey, JSON.stringify(resolved));
        } catch {
          /* storage full or unavailable — ignore */
        }
        return resolved;
      });
    },
    [storageKey]
  );

  return [value, set] as const;
}
