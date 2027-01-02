import { focusManager, useQuery, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { content } from '@/content';

import { LIBRARY_KEY } from './useLibrary';

/** How old the last successful refresh may be before the site is asked again. */
export const REFRESH_EVERY = 5 * 60_000;

/**
 * Keeps the saved lessons up to date in the background: at the start, every few minutes, and when
 * the learner comes back to the app. A refresh that fails, or leaves a lesson behind, is tried
 * again after growing waits (TanStack Query's retries). A development build does not refresh by
 * itself: its courses come from the starter pack or the copy saved before, and its preview lessons
 * from the files on the author's computer.
 */
export function useRefresh(queries: QueryClient) {
  // A browser tells TanStack Query when the page is looked at again; on a phone the app does.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = AppState.addEventListener('change', (state) =>
      focusManager.setFocused(state === 'active'),
    );
    return () => subscription.remove();
  }, []);
  useQuery(
    {
      queryKey: ['refresh'],
      queryFn: async () => {
        const result = await content.refresh();
        if (!result.ok) throw new Error(result.reason);
        // The screens that show the list read it again, also when a lesson was left behind.
        void queries.invalidateQueries({ queryKey: LIBRARY_KEY });
        if (result.failed.length > 0) throw new Error('Some lessons were not downloaded');
        return result;
      },
      enabled: !__DEV__,
      staleTime: REFRESH_EVERY,
      refetchInterval: REFRESH_EVERY,
      // Nothing on screen reads the result.
      notifyOnChangeProps: [],
    },
    // Given here, since the caller is above the provider.
    queries,
  );
}
