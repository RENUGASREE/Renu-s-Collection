import { useEffect, useRef } from "react";

const STORAGE_PREFIX = "admin:scroll:";

function storageKey(pathname: string): string {
  return `${STORAGE_PREFIX}${pathname}`;
}

/** Save the current window scrollY for an admin list route before navigating to an edit/create form. */
export function saveAdminRouteScroll(pathname: string): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(storageKey(pathname), String(window.scrollY));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

/** Returns true if a saved scroll position exists for the given route. */
export function hasSavedAdminRouteScroll(pathname: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return sessionStorage.getItem(storageKey(pathname)) !== null;
  } catch {
    return false;
  }
}

/**
 * Restores a previously saved scroll position for `pathname` once `isReady` becomes true.
 * Consumes the saved entry so subsequent fresh visits start at the top.
 */
export function useRestoreAdminScroll(pathname: string, isReady: boolean): void {
  const restoredRef = useRef(false);

  useEffect(() => {
    if (!isReady || restoredRef.current || typeof window === "undefined") return;
    let raw: string | null = null;
    try {
      const key = storageKey(pathname);
      raw = sessionStorage.getItem(key);
      if (raw !== null) sessionStorage.removeItem(key);
    } catch {
      return;
    }

    if (raw === null) return;
    const y = Number(raw);
    if (!Number.isFinite(y) || y < 0) return;

    restoredRef.current = true;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.scrollTo({ top: y, behavior: "instant" as ScrollBehavior });
      });
    });
  }, [pathname, isReady]);
}
