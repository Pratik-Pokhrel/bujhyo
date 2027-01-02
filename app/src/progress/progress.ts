import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

import { isDeepEqual } from '@/lesson/form';

/**
 * What the learner did: the lessons they finished and the ones they bookmarked, by lesson id,
 * oldest first. It stays on this device (plan, section 8). An id stays saved when its lesson
 * leaves the list, so it counts again if the lesson returns; the screens show listed lessons only.
 */
export type Progress = { completed: readonly string[]; bookmarks: readonly string[] };

/** Where it is saved (AsyncStorage on Android and iOS, local storage on the web). */
export const PROGRESS_KEY = 'bujhyo.progress';

type Change = { list: keyof Progress; id: string; on: boolean };

const EMPTY: Progress = { completed: [], bookmarks: [] };

/** What was last read from storage or written to it. */
let saved: Progress = EMPTY;
/** Changes that are not in storage yet, oldest first. */
let pending: readonly Change[] = [];
/** What the screens show: `saved` with the pending changes. */
let current: Progress = EMPTY;
const listeners = new Set<() => void>();
/** Reads and writes run one after another, so that none works from an older copy. */
let queue: Promise<void> = Promise.resolve();

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getProgress = (): Progress => current;

/** The same object when the change is there already. */
function withChange(progress: Progress, { list, id, on }: Change): Progress {
  if (progress[list].includes(id) === on) return progress;
  const ids = on ? [...progress[list], id] : progress[list].filter((each) => each !== id);
  return { ...progress, [list]: ids };
}

function show() {
  const next = pending.reduce(withChange, saved);
  // A save gives an equal but new object: keeping the old one spares the screens a redraw.
  if (isDeepEqual(next, current)) return;
  current = next;
  listeners.forEach((listener) => listener());
}

const idsIn = (value: unknown): string[] =>
  Array.isArray(value) ? [...new Set(value.filter((id) => typeof id === 'string'))] : [];

/** Rejects when the storage cannot be read; text that is not saved progress reads as none. */
async function read(): Promise<Progress> {
  const text = await AsyncStorage.getItem(PROGRESS_KEY);
  try {
    const { completed, bookmarks } = JSON.parse(text ?? '{}');
    return { completed: idsIn(completed), bookmarks: idsIn(bookmarks) };
  } catch {
    return EMPTY;
  }
}

/**
 * Adds the pending changes to what storage holds now, not to the copy read at start: another
 * browser tab may have saved since, and a storage that could not be read at start must not be
 * overwritten with nearly nothing. After a failure the changes stay pending, so the next save
 * tries them again.
 */
async function save() {
  const changes = pending;
  if (changes.length === 0) return;
  try {
    const next = changes.reduce(withChange, await read());
    await AsyncStorage.setItem(PROGRESS_KEY, JSON.stringify(next));
    saved = next;
    pending = pending.slice(changes.length);
  } catch {
    // Kept until the app closes; the learner goes on.
  }
  show();
}

function change(made: Change) {
  if (withChange(current, made) !== current) {
    pending = [...pending, made];
    show();
  }
  // A change whose save failed is still pending: making it again tries the save again.
  if (pending.length > 0) queue = queue.then(save);
}

/** The learner reached the end of the lesson. */
export const completeLesson = (id: string) => change({ list: 'completed', id, on: true });

export const setBookmark = (id: string, on: boolean) => change({ list: 'bookmarks', id, on });

/** Reads the saved progress, once at start. Never rejects: without it the app starts empty. */
export function loadProgress(): Promise<void> {
  queue = queue.then(async () => {
    try {
      saved = await read();
    } catch {
      // Nothing to show yet; the next change reads again before it saves.
    }
    show();
  });
  return queue;
}

/** The learner's progress; a component using it redraws when it changes. */
export function useProgress(): Progress {
  return useSyncExternalStore(subscribe, getProgress, getProgress);
}
