import { useEffect, useState } from "react";

export type ThemeMode = "system" | "light" | "dark";
const KEY = "los6.theme";

function apply(mode: ThemeMode) {
  const el = document.documentElement;
  if (mode === "system") el.removeAttribute("data-theme");
  else el.setAttribute("data-theme", mode);
}

function read(fallback: ThemeMode): ThemeMode {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" || v === "system" ? v : fallback;
  } catch {
    return fallback;
  }
}

/** Theme preference per device. The dashboard defaults to dark, spectators follow their phone. */
export function useTheme(fallback: ThemeMode = "system") {
  const [mode, setMode] = useState<ThemeMode>(() => read(fallback));
  useEffect(() => {
    apply(mode);
    try {
      localStorage.setItem(KEY, mode);
    } catch {}
  }, [mode]);
  return [mode, setMode] as const;
}
