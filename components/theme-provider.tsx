"use client";

import * as React from "react";

export function ThemeProvider({ 
  children, 
  defaultTheme = "dark" 
}: { 
  children: React.ReactNode; 
  attribute?: string; 
  defaultTheme?: string;
  enableSystem?: boolean;
  disableTransitionOnChange?: boolean;
}) {
  const [theme, setTheme] = React.useState<string>(() => {
    if (typeof window !== "undefined") {
      return localStorage.getItem("theme") || defaultTheme;
    }
    return defaultTheme;
  });

  React.useEffect(() => {
    const root = window.document.documentElement;
    root.classList.remove("light", "dark");
    root.classList.add(theme);
    localStorage.setItem("theme", theme);
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

const ThemeContext = React.createContext<{
  theme: string;
  setTheme: (t: string) => void;
} | null>(null);

export const useTheme = () => {
  const context = React.useContext(ThemeContext);
  if (!context) return { theme: "dark", setTheme: () => {} };
  return context;
};
