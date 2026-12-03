"use client";

import { Moon, Sun } from "lucide-react";
import { useSyncExternalStore } from "react";

const STORAGE_KEY = "theme";
const EVENT = "club-theme-change";

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}

function readIsDark(): boolean {
  return document.documentElement.classList.contains("dark");
}

/**
 * The choice is stored in `localStorage` and applied to `<html class="dark">`,
 * which is what the Tailwind `dark:` variant keys off.
 */
export function ThemeToggle() {
  // The class on <html> is the source of truth; the toggle only mirrors it.
  const isDark = useSyncExternalStore(
    subscribe,
    readIsDark,
    () => false,
  );

  function toggle() {
    const next = !isDark;
    document.documentElement.classList.toggle("dark", next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "dark" : "light");
    } catch {
      // A browser with storage disabled still gets the theme for this page.
    }
    window.dispatchEvent(new Event(EVENT));
  }

  return (
    <button
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      className="flex size-10 shrink-0 items-center justify-center rounded-md bg-card text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      onClick={toggle}
      type="button"
    >
      {isDark ? (
        <Sun aria-hidden="true" className="size-4" />
      ) : (
        <Moon aria-hidden="true" className="size-4" />
      )}
    </button>
  );
}
