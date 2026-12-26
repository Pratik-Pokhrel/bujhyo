import { useColorScheme } from 'react-native';

import { colors, type Theme } from './colors';

/** The colours for the phone's light or dark setting. */
export function useTheme(): Theme {
  return colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
}
