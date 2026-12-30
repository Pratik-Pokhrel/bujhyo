import { ENGINE_VERSION } from '@/schema/lesson';

import type { Disk } from './disk.types';
import {
  lessonFile,
  readLibrary,
  readManifest,
  type Library,
  type ListedLesson,
  type Published,
} from './manifest';
import type { Network } from './network';

/**
 * The content store (plan, section 11): the published lessons on this device. The saved copy is
 * the normal path and the network only improves it: a saved lesson opens without asking the
 * site, and refresh() brings the saved copies up to date in the background. Nothing downloaded
 * is used unless its fingerprint is the one in the published list.
 */

/**
 * Why a file is not here. `unreachable`: no answer, an error, or something that is not our list
 * (a Wi-Fi sign-in page). `damaged`: a lesson file that is not as published. `storage`: it
 * cannot be saved.
 */
export type Failure = 'unreachable' | 'damaged' | 'storage';

export type LessonAnswer =
  /** The lesson file, checked against its fingerprint but not yet against the lesson rules. */
  | { kind: 'file'; data: unknown }
  /** No published lesson has the id. */
  | { kind: 'missing' }
  /** It needs a newer app: by its `minEngine`, or because this one cannot read its entry. */
  | { kind: 'newer' }
  | { kind: 'unavailable'; reason: Failure };

export type RefreshResult =
  /** `failed`: lessons that could not be downloaded; an older saved copy of one is kept. */
  | { ok: true; failed: string[] }
  | { ok: false; reason: Failure };

export type ContentStore = {
  /** The lesson with this id: the saved copy, or else downloaded now. Never rejects. */
  open(id: string): Promise<LessonAnswer>;
  /** Fetches the published list and what is new in it. Never rejects. */
  refresh(): Promise<RefreshResult>;
};

export type StoreOptions = {
  disk: Disk;
  network: Network;
  /** Whether refresh() downloads every lesson, or only the list. */
  keepsAll: boolean;
  engine?: number;
  now?: () => number;
};

/** The saved list, beside the lesson files. No lesson file can have this name. */
const LIBRARY = 'library.json';

/** How many lessons are downloaded at the same time. */
const AT_ONCE = 4;

type Download = { text: string } | { failure: Failure };

/** The first half of a refresh: the published list. */
type Listing =
  | { ok: true; manifest: Published; askedAt: number }
  | { ok: false; reason: Failure };

export function createContentStore({
  disk,
  network,
  keepsAll,
  engine = ENGINE_VERSION,
  now = Date.now,
}: StoreOptions): ContentStore {
  let library: Library | undefined;
  let loading: Promise<void> | undefined;
  let refreshing: { list: Promise<Listing>; done: Promise<RefreshResult> } | undefined;
  /** Downloads under way, by file name, so that a file is never written twice at once. */
  const downloads = new Map<string, Promise<Download>>();

  /** Reads the saved list, once. Without a usable one the store starts empty. */
  const load = () => {
    loading ??= disk.read(LIBRARY).then(
      (text) => {
        library = text === undefined ? undefined : readLibrary(text);
      },
      () => undefined,
    );
    return loading;
  };

  const find = (id: string) => library?.lessons.find((lesson) => lesson.id === id);

  /** The saved copy; undefined when there is none, or when it was damaged on the device. */
  const saved = (lesson: ListedLesson) =>
    disk.read(lessonFile(lesson), lesson.sha256).catch(() => undefined);

  const fetchOnce = async (lesson: ListedLesson, fresh: boolean): Promise<Download> => {
    const text = await network.get(lesson.file, { fresh });
    if (text === undefined) return { failure: 'unreachable' };
    try {
      const whole = await disk.save(lessonFile(lesson), text, lesson.sha256);
      return whole ? { text } : { failure: 'damaged' };
    } catch {
      return { failure: 'storage' };
    }
  };

  const fetchLesson = async (lesson: ListedLesson): Promise<Download> => {
    const file = await fetchOnce(lesson, false);
    // A cache may go on handing out a damaged copy for a while: ask once more, past it.
    const damaged = 'failure' in file && file.failure === 'damaged';
    return damaged ? fetchOnce(lesson, true) : file;
  };

  const download = (lesson: ListedLesson): Promise<Download> => {
    const name = lessonFile(lesson);
    const running = downloads.get(name);
    if (running) return running;
    const started = fetchLesson(lesson).finally(() => downloads.delete(name));
    downloads.set(name, started);
    return started;
  };

  const get = async (lesson: ListedLesson): Promise<Download> => {
    const text = await saved(lesson);
    return text === undefined ? download(lesson) : { text };
  };

  /**
   * Deletes files the list no longer uses. A file whose name starts with that of a used or
   * downloading one stays: a part file can be the only copy of a lesson (disk.native.ts), and one
   * beside a whole file is overwritten by the next save. A failure only leaves a file behind.
   */
  const tidy = async (lessons: ListedLesson[]) => {
    const kept = [LIBRARY, ...lessons.map(lessonFile), ...downloads.keys()];
    const names = await disk.list();
    for (const name of names) {
      if (!kept.some((file) => name.startsWith(file))) await disk.remove(name);
    }
  };

  /** The saved entry for this id, when its file is here. */
  const savedEntry = async (id: string) => {
    const entry = find(id);
    return entry !== undefined && (await saved(entry)) !== undefined ? entry : undefined;
  };

  const fetchList = async (): Promise<Listing> => {
    await load();
    const askedAt = now();
    const text = await network.get('manifest.json', { fresh: true });
    const manifest = text === undefined ? undefined : readManifest(text);
    return manifest ? { ok: true, manifest, askedAt } : { ok: false, reason: 'unreachable' };
  };

  /** The second half of a refresh: downloads what is new, saves the list and tidies. */
  const bringUpToDate = async (manifest: Published, askedAt: number): Promise<RefreshResult> => {
    const failed: string[] = [];
    /**
     * Set when trying the other lessons is not worth it. A full batch of downloads got no answer:
     * waiting them all out would take long, and fewer say too little, since one file can be
     * missing from a site that answers. Or a file could not be saved: a full device refuses the
     * next one too, so each would be downloaded for nothing.
     */
    let givenUp = false;
    /**
     * The entry to list: the published one, or the saved one while this app has nothing newer
     * that it can use.
     */
    const update = async (lesson: ListedLesson, tried: Download[]): Promise<ListedLesson> => {
      if (lesson.minEngine <= engine) {
        if (!keepsAll || (await saved(lesson)) !== undefined) return lesson;
        if (!givenUp) {
          const file = await download(lesson);
          tried.push(file);
          if ('text' in file) return lesson;
        }
        failed.push(lesson.id);
      }
      return (await savedEntry(lesson.id)) ?? lesson;
    };
    const lessons: ListedLesson[] = [];
    for (let i = 0; i < manifest.lessons.length; i += AT_ONCE) {
      const tried: Download[] = [];
      const batch = manifest.lessons.slice(i, i + AT_ONCE);
      lessons.push(...(await Promise.all(batch.map((lesson) => update(lesson, tried)))));
      const failures = tried.map((file) => ('failure' in file ? file.failure : undefined));
      givenUp ||=
        failures.includes('storage') ||
        (failures.length === AT_ONCE && failures.every((failure) => failure === 'unreachable'));
    }
    // A lesson whose new entry cannot be read is still published: keep what is saved of it.
    for (const id of manifest.skipped) {
      const entry = await savedEntry(id);
      if (entry !== undefined) lessons.push(entry);
    }

    const next: Library = { courses: manifest.courses, lessons, checkedAt: askedAt };
    library = next;
    try {
      // The list is saved after the files it names, and old files are deleted after the list
      // that named them is replaced, so the old list keeps its files until then.
      await disk.save(LIBRARY, JSON.stringify(next));
      await tidy(lessons);
    } catch {
      // The new list still counts until the app closes; the next start fetches it again.
    }
    return { ok: true, failed };
  };

  /** The refresh under way, or a new one. `list` is ready long before `done`. */
  const startRefresh = () => {
    if (refreshing) return refreshing;
    const list = fetchList();
    const done = list.then((listing) => {
      // Without a list the refresh is over at once, so that the next call asks again.
      if (!listing.ok) {
        refreshing = undefined;
        return listing;
      }
      return bringUpToDate(listing.manifest, listing.askedAt).finally(() => {
        refreshing = undefined;
      });
    });
    // open() waits for `list` only, so `done` may have nobody else to take its rejection.
    done.catch(() => undefined);
    refreshing = { list, done };
    return refreshing;
  };

  const refresh = () => startRefresh().done;

  const read = async (lesson: ListedLesson): Promise<LessonAnswer> => {
    if (lesson.minEngine > engine) return { kind: 'newer' };
    const file = await get(lesson);
    if ('failure' in file) return { kind: 'unavailable', reason: file.failure };
    try {
      return { kind: 'file', data: JSON.parse(file.text) };
    } catch {
      return { kind: 'unavailable', reason: 'damaged' };
    }
  };

  const open = async (id: string): Promise<LessonAnswer> => {
    await load();
    const known = find(id);
    const first = known === undefined ? undefined : await read(known);
    if (first !== undefined && first.kind !== 'unavailable') return first;
    // Not in the saved list, or its file is gone from the site: the list may be out of date.
    // Only the published list is waited for, not the download of the whole library.
    const listing = await startRefresh().list;
    if (!listing.ok) {
      // Only a full device is the file's own trouble. A 'damaged' file with no list is more
      // likely a Wi-Fi sign-in page, which answers for everything.
      if (first?.kind === 'unavailable' && first.reason === 'storage') return first;
      return { kind: 'unavailable', reason: listing.reason };
    }
    const lesson = listing.manifest.lessons.find((entry) => entry.id === id);
    if (lesson !== undefined) return read(lesson);
    return { kind: listing.manifest.skipped.includes(id) ? 'newer' : 'missing' };
  };

  return { open, refresh };
}
