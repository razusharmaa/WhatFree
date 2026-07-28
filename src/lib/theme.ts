"use client";

// ---------------------------------------------------------------------------
// Theme system (light / dark / system) — deliberately NOT next-themes.
//
// next-themes injects its no-flash script from a *client* component, which
// React 19 flags ("Encountered a script tag while rendering React component").
// We instead run the no-flash script from the *server* root layout (see
// `THEME_SCRIPT`), which React never warns about, and reproduce next-themes'
// one genuinely valuable trick — a MutationObserver that re-applies the class
// if a React re-render ever strips it (the original "flashes to white" bug).
// ---------------------------------------------------------------------------

import * as React from "react";

export type ThemeMode = "light" | "dark" | "system";

/** localStorage key — kept as "theme" so choices made under next-themes carry over. */
const KEY = "theme";

/**
 * Inline, self-contained no-flash script. Rendered once by the server layout in
 * <head> so it runs before first paint. Besides applying the stored theme it
 * installs a MutationObserver that re-asserts the `dark` class whenever it drifts
 * from what localStorage says — this is what keeps React re-renders from washing
 * the page to light. Written as a minified IIFE string (no bundler involvement).
 */
export const THEME_SCRIPT = `(function(){try{var K='theme';var mq=matchMedia('(prefers-color-scheme: dark)');function want(){var m=localStorage.getItem(K)||'system';return m==='dark'||(m!=='light'&&mq.matches);}function apply(){var el=document.documentElement,d=want();if(d!==el.classList.contains('dark'))el.classList.toggle('dark',d);var cs=d?'dark':'light';if(el.style.colorScheme!==cs)el.style.colorScheme=cs;}apply();new MutationObserver(apply).observe(document.documentElement,{attributes:true,attributeFilter:['class']});mq.addEventListener('change',function(){var m=localStorage.getItem(K);if(!m||m==='system')apply();});}catch(e){}})();`;

/** Resolve a mode to a concrete dark boolean (reads the OS preference for "system"). */
function isDark(mode: ThemeMode): boolean {
  if (mode === "dark") return true;
  if (mode === "light") return false;
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
}

/** Read the stored preference (defaults to "system"). Safe on the server. */
export function getStoredMode(): ThemeMode {
  if (typeof window === "undefined") return "system";
  try {
    const m = localStorage.getItem(KEY);
    return m === "light" || m === "dark" ? m : "system";
  } catch {
    return "system";
  }
}

/** Persist + apply a theme choice, then notify any mounted toggles. */
export function applyTheme(mode: ThemeMode): void {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    /* private mode / disabled storage */
  }
  const dark = isDark(mode);
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
  window.dispatchEvent(new CustomEvent("themechange"));
}

/**
 * Reactive theme state for UI (toggles, sonner). Starts at "system" so the first
 * client render matches the server (no hydration mismatch), then syncs to the
 * stored value after mount and stays in sync across toggles, tabs and OS changes.
 */
export function useThemeMode(): [ThemeMode, (mode: ThemeMode) => void] {
  const [mode, setMode] = React.useState<ThemeMode>("system");

  React.useEffect(() => {
    const sync = () => setMode(getStoredMode());
    sync();
    window.addEventListener("themechange", sync);
    window.addEventListener("storage", sync); // cross-tab
    return () => {
      window.removeEventListener("themechange", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const set = React.useCallback((next: ThemeMode) => {
    applyTheme(next);
    setMode(next);
  }, []);

  return [mode, set];
}
