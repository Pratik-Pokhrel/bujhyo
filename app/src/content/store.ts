import { ENGINE_VERSION } from '@/schema/lesson';

import type { Disk } from './disk.types';
import {
  lessonFile,
  readLibrary,
  readManifest,
  type Library,
  type ListedLesson,
  type Manifest,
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
  /**
   * The lesson file, not yet checked against the lesson rules. A downloaded or saved one has
   * had its fingerprint checked; one from the pack is not checked on the device.
   */
  | { kind: 'file'; data: unknown }
  /** No published lesson has the id. */
  | { kind: 'missing' }
  /** It needs a newer app: by its `minEngine`, or because this one cannot read its entry. */
  | { kind: 'newer' }
  | { kind: 'unavailable'; reason: Failure };

export type LibraryAnswer =
  | { kind: 'library'; library: Library }
  /** Nothing is saved here, and the site cannot be reached. */
  | { kind: 'unavailable' };

export type RefreshResult =
  /** `failed`: lessons that could not be downloaded; an older saved copy of one is kept. */
  | { ok: true; failed: string[] }
  | { ok: false; reason: Failure };

export type ContentStore = {
  /**
   * The lesson with this id: the saved copy, or else the pack's, or else one downloaded now.
   * When a listed lesson cannot be had or run that way, the pack's version, even an older one.
   * Never rejects.
   */
  open(id: string): Promise<LessonAnswer>;
  /**
   * The courses and lessons to choose from: the saved list, or else the published one. It does
   * not wait for a newer list when there is a saved one: ask again after a refresh. Never rejects.
   */
  list(): Promise<LibraryAnswer>;
  /** Fetches the published list and what is new in it. Never rejects. */
  refresh(): Promise<RefreshResult>;
};

/**
 * Lessons that come with the app: the published list, and the text of each file in it. They are
 * read from inside the app and never copied to the device. `id` changes when the list does.
 */
export type StarterPack = { id: string; manifest: unknown; files: Record<string, string> };

export type StoreOptions = {
  disk: Disk;
  network: Network;
  /** Whether refresh() downloads every lesson, or only the list. */
  keepsAll: boolean;
  /** Lessons inside the app, used where the device has no copy of its own. */
  starter?: StarterPack;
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
  starter,
  engine = ENGINE_VERSION,
  now = Date.now,
}: StoreOptions): ContentStore {
  let library: Library | undefined;
  let loading: Promise<void> | undefined;
  let refreshing: { list: Promise<Listing>; done: Promise<RefreshResult> } | undefined;
  /** Downloads under way, by file name, so that a file is never written twice at once. */
  const downloads = new Map<string, Promise<Download>>();

  const pack = starter && readManifest(JSON.stringify(starter.manifest));
  /** The pack's lesson files, by fingerprint. */
  const packed = new Map(pack?.lessons.map(({ sha256, file }) => [sha256, starter?.files[file]]));

  const find = (id: string) => library?.lessons.find((lesson) => lesson.id === id);

  /**
   * The copy on the device, or else the same file in the pack; undefined when there is neither.
   * A copy that was damaged on the device counts as none.
   */
  const saved = async (lesson: ListedLesson) => {
    const copy = await disk.read(lessonFile(lesson), lesson.sha256).catch(() => undefined);
    return copy ?? packed.get(lesson.sha256);
  };

  /**
   * The saved list and the pack's as one. A saved entry replaces the pack's for the same lesson
   * only if it is no older, this app can run it and its file is here.
   */
  const together = async (kept: Library | undefined, pack: Manifest): Promise<Library> => {
    const lessons = new Map(pack.lessons.map((lesson) => [lesson.id, lesson]));
    for (const lesson of kept?.lessons ?? []) {
      const other = lessons.get(lesson.id);
      // The same file as the pack's: nothing to choose, and no need to read the disk.
      if (other?.sha256 === lesson.sha256) continue;
      const wins =
        !other ||
        (lesson.version >= other.version &&
          lesson.minEngine <= engine &&
          (await saved(lesson)) !== undefined);
      if (wins) lessons.set(lesson.id, lesson);
    }
    const courses = kept?.courses ?? [];
    const added = pack.courses.filter((course) => !courses.some(({ id }) => id === course.id));
    return {
      courses: [...courses, ...added],
      lessons: [...lessons.values()],
      checkedAt: kept?.checkedAt ?? null,
    };
  };

  /**
   * Reads the saved list, once. After an app with this same pack has fetched the published
   * list, that list is what counts, so a withdrawn lesson stays gone. Otherwise, as on the
   * first start or after an app update, the saved list and the pack's are put together.
   * Nothing is written.
   */
  const load = () => {
    loading ??= (async () => {
      const text = await disk.read(LIBRARY).catch(() => undefined);
      const kept = text === undefined ? undefined : readLibrary(text);
      library = !pack || kept?.starter === starter?.id ? kept : await together(kept, pack);
    })();
    return loading;
  };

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

  const packEntry = (id: string) => pack?.lessons.find((lesson) => lesson.id === id);

  /**
   * The saved entry for this id when its file is here, or else the pack's, so that the list names
   * a version that can be played. Undefined for an id that is not in the saved list.
   */
  const savedEntry = async (id: string) => {
    const entry = find(id);
    if (entry === undefined || (await saved(entry)) !== undefined) return entry;
    return packEntry(id);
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

    const next: Library = {
      courses: manifest.courses,
      lessons,
      checkedAt: askedAt,
      // Left out of the file where there is no pack.
      starter: starter?.id,
    };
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

  /** The lesson by the saved list, or else by the published one. */
  const openListed = async (id: string, known?: ListedLesson): Promise<LessonAnswer> => {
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

  const open = async (id: string): Promise<LessonAnswer> => {
    await load();
    const known = find(id);
    const answer = await openListed(id, known);
    // Only for a listed lesson: a withdrawn one stays gone.
    if (answer.kind === 'file' || answer.kind === 'missing' || known === undefined) return answer;
    const inApp = packEntry(id);
    const spare = inApp && (await read(inApp));
    return spare?.kind === 'file' ? spare : answer;
  };

  const list = async (): Promise<LibraryAnswer> => {
    await load();
    // Nothing saved, as on a first visit on the web: a refresh that succeeds sets the list.
    if (library === undefined) await refresh();
    return library === undefined ? { kind: 'unavailable' } : { kind: 'library', library };
  };

  return { open, list, refresh };
}
