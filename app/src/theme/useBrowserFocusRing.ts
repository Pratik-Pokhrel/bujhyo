import { useEffect } from 'react';
import { Platform } from 'react-native';

/**
 * On the web, draws the ring around what has the keyboard focus in the accent of the colour set.
 * The browser's own ring cannot be seen on the dark background. On Android and iOS it does
 * nothing.
 */
export function useBrowserFocusRing(color: string) {
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const rule = document.createElement('style');
    rule.textContent = `:focus-visible { outline: 2px solid ${color}; outline-offset: 2px; }`;
    document.head.appendChild(rule);
    return () => rule.remove();
  }, [color]);
}
