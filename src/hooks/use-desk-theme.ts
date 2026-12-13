import { useEffect } from "react";

/**
 * Puts Ringer's scorekeeper colours behind the tournament desk.
 *
 * The palette hangs off `data-desk` on `<html>`, so dialogs and menus — which
 * render outside the page tree — wear it too. Other screens keep the
 * scoreboard's own day and night themes, so the desk looks the same at any
 * hour, the way Ringer does.
 */
export function useDeskTheme() {
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.desk = "true";
    return () => {
      delete root.dataset.desk;
    };
  }, []);
}
