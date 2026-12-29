import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

/**
 * Which colour set the app shows. It opens dark (the "dark explainer" style); the learner can
 * switch to light on the home screen, and the choice is saved on the device. It does not
 * follow the phone's own setting.
 */
export type Scheme = 'light' | 'dark';

export const DEFAULT_SCHEME: Scheme = 'dark';

/** Where the choice is saved (AsyncStorage on Android and iOS, local storage on the web). */
export const SCHEME_KEY = 'bujhyo.colorScheme';

let current: Scheme = DEFAULT_SCHEME;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getScheme = (): Scheme => current;

/** Shows `scheme` everywhere at once and, unless `save` is false, saves it for the next start. */
export function setScheme(scheme: Scheme, { save = true } = {}) {
  if (scheme !== current) {
    current = scheme;
    listeners.forEach((listener) => listener());
  }
  // A failed save only means the choice is not remembered next time; the app goes on.
  if (save) AsyncStorage.setItem(SCHEME_KEY, scheme).catch(() => undefined);
}

/**
 * Reads the saved choice, once at start. Anything other than a saved "light" or "dark", or a
 * storage that cannot be read, leaves the default.
 */
export async function loadScheme(): Promise<void> {
  try {
    const saved = await AsyncStorage.getItem(SCHEME_KEY);
    if (saved === 'light' || saved === 'dark') setScheme(saved, { save: false });
  } catch {
    // Keep the default: the colours are a preference, never a reason not to start.
  }
}

/** The colour set to show; a component using it redraws when the learner switches. */
export function useScheme(): Scheme {
  return useSyncExternalStore(subscribe, getScheme, getScheme);
}
