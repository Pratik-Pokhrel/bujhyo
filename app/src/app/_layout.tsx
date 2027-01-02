import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, type Theme as NavigationTheme } from 'expo-router';
import { useEffect, useState } from 'react';

import { useRefresh } from '@/content/useRefresh';
import { loadProgress } from '@/progress/progress';
import { colors } from '@/theme/colors';
import { loadScheme, useScheme, type Scheme } from '@/theme/scheme';
import { useBrowserColorScheme } from '@/theme/useBrowserColorScheme';
import { useBrowserFocusRing } from '@/theme/useBrowserFocusRing';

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
  const [queries] = useState(() => new QueryClient());
  const scheme = useScheme();
  useBrowserColorScheme(scheme);
  useBrowserFocusRing(colors[scheme].accent);

  // The saved colour set and progress are read before the first screen draws, so a learner who
  // chose light never sees a dark screen first, nor their lessons as not done. Reading them takes
  // a few milliseconds.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    Promise.all([loadScheme(), loadProgress()]).finally(() => setReady(true));
  }, []);
  // In the background: fetches new and changed lessons.
  useRefresh(queries);
  if (!ready) return null;

  return (
    <QueryClientProvider client={queries}>
      <ThemeProvider value={navigationTheme(scheme)}>
        <Stack screenOptions={{ headerShown: false }} />
      </ThemeProvider>
    </QueryClientProvider>
  );
}
