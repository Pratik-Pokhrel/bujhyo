import { content } from '@/content';

import { useAnswer } from './useAnswer';

/** The list's place in the query cache; a refresh marks it as out of date (useRefresh.ts). */
export const LIBRARY_KEY = ['library'];

/** The courses and lessons on this device, for the home, course and bookmarks screens. */
export const useLibrary = () => useAnswer({ key: LIBRARY_KEY, ask: content.list });
