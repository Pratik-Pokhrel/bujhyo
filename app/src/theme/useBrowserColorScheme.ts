import { useEffect } from 'react';
import { Platform } from 'react-native';

/**
 * On the web, tells the browser which colour set the app is showing, so the parts the browser
 * draws itself, such as scrollbars, match it (plan, section 17: dark mode). Without it a dark
 * page gets a light scrollbar. On Android and iOS it does nothing.
 */
export function useBrowserColorScheme(scheme: 'light' | 'dark') {
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    document.documentElement.style.colorScheme = scheme;
  }, [scheme]);
}
