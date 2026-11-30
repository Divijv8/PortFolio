import { createContext, useContext, useLayoutEffect, useState } from "react";
import { flushSync } from "react-dom";
import { burnTransition } from "@/lib/burnTransition";

export type Theme = "light" | "dark";

const ThemeContext = createContext<{ theme: Theme; toggleTheme: (origin: { x: number; y: number }) => void }>({
  theme: "light",
  toggleTheme: () => {},
});

export const ThemeProvider = ({ children }: { children: React.ReactNode }) => {
  const [theme, setTheme] = useState<Theme>(() => {
    if (typeof window !== "undefined") {
      return (localStorage.getItem("theme") as Theme) || "light";
    }
    return "light";
  });

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.remove("light", "dark");
    root.classList.add(theme);
    localStorage.setItem("theme", theme);
  }, [theme]);

  // `origin` is the point on screen the burn spreads from
  const toggleTheme = (origin: { x: number; y: number }) => {
    const next: Theme = theme === "light" ? "dark" : "light";
    burnTransition(origin, next === "dark", () => flushSync(() => setTheme(next)));
  };

  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => useContext(ThemeContext);
