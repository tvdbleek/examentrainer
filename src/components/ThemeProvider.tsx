'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';

export type AppTheme = 'light' | 'dark' | 'dyslexia';
export type DesignTheme = 'studio' | 'simpel' | 'coder';

const THEME_STORAGE_KEY = 'vwo_app_theme_v1';
const DESIGN_THEME_STORAGE_KEY = 'vwo_design_theme_v1';

interface ThemeContextValue {
  theme: AppTheme;
  setTheme: (nextTheme: AppTheme) => void;
  cycleTheme: () => void;
  designTheme: DesignTheme;
  setDesignTheme: (nextDesign: DesignTheme) => void;
  isSettingsOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;
}

const NOOP = () => {};

const FALLBACK_THEME_CONTEXT: ThemeContextValue = {
  theme: 'light',
  setTheme: NOOP,
  cycleTheme: NOOP,
  designTheme: 'studio',
  setDesignTheme: NOOP,
  isSettingsOpen: false,
  openSettings: NOOP,
  closeSettings: NOOP,
};

const ThemeContext = createContext<ThemeContextValue>(FALLBACK_THEME_CONTEXT);

function applyThemeToDocument(theme: AppTheme, designTheme: DesignTheme): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.design = designTheme;
  root.classList.remove(
    'light',
    'dark',
    'theme-dyslexia',
    'design-studio',
    'design-simpel',
    'design-coder'
  );
  root.classList.add(`design-${designTheme}`);
  if (theme === 'dark') {
    root.classList.add('dark');
    root.style.colorScheme = 'dark';
  } else if (theme === 'dyslexia') {
    root.classList.add('theme-dyslexia');
    root.style.colorScheme = 'light';
  } else {
    root.classList.add('light');
    root.style.colorScheme = 'light';
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<AppTheme>('light');
  const [designTheme, setDesignThemeState] = useState<DesignTheme>('studio');
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(false);

  useEffect(() => {
    let initialTheme: AppTheme = 'light';
    let initialDesign: DesignTheme = 'studio';
    try {
      const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (
        savedTheme === 'light' ||
        savedTheme === 'dark' ||
        savedTheme === 'dyslexia'
      ) {
        initialTheme = savedTheme;
      }
      const savedDesign = window.localStorage.getItem(DESIGN_THEME_STORAGE_KEY);
      if (
        savedDesign === 'studio' ||
        savedDesign === 'simpel' ||
        savedDesign === 'coder'
      ) {
        initialDesign = savedDesign;
      }
    } catch {
      // Ignore storage errors
    }
    setThemeState(initialTheme);
    setDesignThemeState(initialDesign);
    applyThemeToDocument(initialTheme, initialDesign);
  }, []);

  const setTheme = useCallback(
    (nextTheme: AppTheme) => {
      setThemeState(nextTheme);
      applyThemeToDocument(nextTheme, designTheme);
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
      } catch {
        // Ignore storage errors
      }
    },
    [designTheme]
  );

  const setDesignTheme = useCallback(
    (nextDesign: DesignTheme) => {
      setDesignThemeState(nextDesign);
      applyThemeToDocument(theme, nextDesign);
      try {
        window.localStorage.setItem(DESIGN_THEME_STORAGE_KEY, nextDesign);
      } catch {
        // Ignore storage errors
      }
    },
    [theme]
  );

  const cycleTheme = useCallback(() => {
    setThemeState((current) => {
      const next: AppTheme =
        current === 'light' ? 'dark' : current === 'dark' ? 'dyslexia' : 'light';
      applyThemeToDocument(next, designTheme);
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, [designTheme]);

  const openSettings = useCallback(() => setIsSettingsOpen(true), []);
  const closeSettings = useCallback(() => setIsSettingsOpen(false), []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      setTheme,
      cycleTheme,
      designTheme,
      setDesignTheme,
      isSettingsOpen,
      openSettings,
      closeSettings,
    }),
    [
      theme,
      setTheme,
      cycleTheme,
      designTheme,
      setDesignTheme,
      isSettingsOpen,
      openSettings,
      closeSettings,
    ]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
