import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SystemUI from 'expo-system-ui';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import { palettes, type ColorScheme, type Palette } from '~/lib/theme';

export type ThemePreference = 'system' | 'light' | 'dark';

interface ThemeValue {
  scheme: ColorScheme;
  colors: Palette;
  preference: ThemePreference;
  setPreference: (p: ThemePreference) => void;
}

const KEY = 'civicsense:theme';
const ThemeContext = createContext<ThemeValue | null>(null);

/** Light by default (as on the website), following the system when asked to. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [preference, setPref] = useState<ThemePreference>('system');

  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((v) => {
        if (v === 'light' || v === 'dark' || v === 'system') setPref(v);
      })
      .catch(() => undefined);
  }, []);

  const scheme: ColorScheme = preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference;
  const colors = palettes[scheme];

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.page).catch(() => undefined);
  }, [colors.page]);

  const value = useMemo<ThemeValue>(
    () => ({
      scheme,
      colors,
      preference,
      setPreference: (p) => {
        setPref(p);
        // Native pickers and dialogs follow the app's choice too.
        Appearance.setColorScheme(p === 'system' ? 'unspecified' : p);
        AsyncStorage.setItem(KEY, p).catch(() => undefined);
      },
    }),
    [scheme, colors, preference],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
