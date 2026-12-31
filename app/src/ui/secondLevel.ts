import { Platform } from 'react-native';

/** Props for a heading below the screen's own. The web has heading levels; phones do not. */
export const secondLevel = Platform.OS === 'web' ? { 'aria-level': 2 } : null;
