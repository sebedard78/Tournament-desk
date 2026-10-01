import { useEffect, useState } from "react";

export type ThemeMode = "day" | "night";

export const THEME_STORAGE_KEY = "ringer-theme";

/**
 * The mode the inline boot script in `index.html` has already applied to
 * `<html>`. Read once at module load — by then the boot script has run — so
 * React's first render agrees with what is on screen and nothing flashes.
 */
const bootMode: ThemeMode =
  typeof document !== "undefined" &&
  document.documentElement.classList.contains("dark")
    ? "night"
    : "day";

function persist(mode: ThemeMode) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Private browsing can refuse storage; the session still works.
  }
}

export function useTheme() {
  const [mode, setMode] = useState<ThemeMode>(bootMode);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", mode === "night");
    root.style.colorScheme = mode;
  }, [mode]);

  // A scoreboard parked on a second screen should follow the setting made
  // from the laptop. `storage` only fires in the *other* windows.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;
      if (event.newValue === "day" || event.newValue === "night") {
        setMode(event.newValue);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const toggle = () => {
    const next: ThemeMode = mode === "night" ? "day" : "night";
    persist(next);
    setMode(next);
  };

  return { mode, toggle };
}
