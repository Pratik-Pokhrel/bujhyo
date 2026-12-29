import { colors, type Theme } from './colors';
import { useScheme } from './scheme';

/** The colours of the set the learner chose: dark unless they switched to light (scheme.ts). */
export function useTheme(): Theme {
  return colors[useScheme()];
}
