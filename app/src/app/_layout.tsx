import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type Theme as NavigationTheme } from 'expo-router';
import { useEffect, useState } from 'react';

import { colors } from '@/theme/colors';
import { loadScheme, useScheme, type Scheme } from '@/theme/scheme';
import { useBrowserColorScheme } from '@/theme/useBrowserColorScheme';

/**
 * The navigator's own colours (the background between screens, for example), taken from the
 * app's colour sets rather than the router's defaults, so a screen change never flashes another
 * shade. Only the font settings come from the router's themes.
 */
function navigationTheme(scheme: Scheme): NavigationTheme {
  const theme = colors[scheme];
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  return {
    dark: scheme === 'dark',
    fonts: base.fonts,
    colors: {
      primary: theme.accent,
      background: theme.background,
      card: theme.surface,
      text: theme.text,
      border: theme.divider,
      notification: theme.wrong,
    },
  };
}

export default function RootLayout() {
  const scheme = useScheme();
  useBrowserColorScheme(scheme);

  // The saved colour set is read before the first screen draws, so a learner who chose light
  // never sees a dark screen first. Reading it takes a few milliseconds.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    loadScheme().finally(() => setReady(true));
  }, []);
  if (!ready) return null;

  return (
    <ThemeProvider value={navigationTheme(scheme)}>
      <Stack screenOptions={{ headerShown: false }} />
    </ThemeProvider>
  );
}
