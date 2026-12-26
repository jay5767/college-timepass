import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Theme = "light" | "dark";
export type ThemePreference = "light" | "dark" | "auto";

interface ThemeContextValue {
  theme: Theme;
  themePreference: ThemePreference;
  toggleTheme: () => void;
  setTheme: (theme: ThemePreference) => void;
  reducedMotion: boolean;
  setReducedMotion: (enabled: boolean) => void;
  performanceMode: boolean;
  setPerformanceMode: (enabled: boolean) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const STORAGE_KEY = "ctp-theme";
const REDUCED_MOTION_KEY = "ragnarok-reduced-motion";
const PERF_MODE_KEY = "ragnarok-performance-mode";

function getSystemTheme(): Theme {
  if (typeof window === "undefined") return "dark";
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function getInitialPreference(): ThemePreference {
  if (typeof window === "undefined") return "dark";
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === "light" || saved === "dark" || saved === "auto") return saved;
  return "auto";
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [themePreference, setThemePreference] = useState<ThemePreference>(getInitialPreference);
  const [systemTheme, setSystemTheme] = useState<Theme>(getSystemTheme);
  const [reducedMotion, setReducedMotionState] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem(REDUCED_MOTION_KEY) === "1";
  });
  const [performanceMode, setPerformanceModeState] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem(PERF_MODE_KEY) === "1";
  });

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!mq) return;
    const onChange = () => setSystemTheme(mq.matches ? "dark" : "light");
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, []);

  const theme: Theme = themePreference === "auto" ? systemTheme : themePreference;

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(STORAGE_KEY, themePreference);
  }, [theme, themePreference]);

  useEffect(() => {
    if (reducedMotion) {
      document.documentElement.setAttribute("data-reduced-motion", "true");
    } else {
      document.documentElement.removeAttribute("data-reduced-motion");
    }
    localStorage.setItem(REDUCED_MOTION_KEY, reducedMotion ? "1" : "0");
  }, [reducedMotion]);

  useEffect(() => {
    if (performanceMode) {
      document.documentElement.setAttribute("data-performance-mode", "true");
    } else {
      document.documentElement.removeAttribute("data-performance-mode");
    }
    localStorage.setItem(PERF_MODE_KEY, performanceMode ? "1" : "0");
  }, [performanceMode]);

  const setTheme = (next: ThemePreference) => setThemePreference(next);
  const toggleTheme = () => setThemePreference(theme === "light" ? "dark" : "light");
  const setReducedMotion = (enabled: boolean) => setReducedMotionState(enabled);
  const setPerformanceMode = (enabled: boolean) => setPerformanceModeState(enabled);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        themePreference,
        toggleTheme,
        setTheme,
        reducedMotion,
        setReducedMotion,
        performanceMode,
        setPerformanceMode,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside ThemeProvider");
  return ctx;
}
