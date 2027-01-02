import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import RootLayout from '@/app/_layout';
import BookmarksRoute from '@/app/bookmarks';
import CourseRoute from '@/app/course/[id]';
import HomeScreen from '@/app/index';
import LessonRoute from '@/app/lesson/[id]';
import { content } from '@/content';
import { readManifest } from '@/content/manifest';
import sample from '@/lesson/dev-sample.json';
import { fetchLessonFile } from '@/preview/client';
import { loadProgress, PROGRESS_KEY } from '@/progress/progress';

import pack from '../../assets/starter/pack.json';

jest.mock('@/content', () => ({
  content: { open: jest.fn(), list: jest.fn(), refresh: jest.fn() },
}));
jest.mock('@/preview/client', () => ({
  ...jest.requireActual('@/preview/client'),
  fetchLessonFile: jest.fn(),
}));
const fetchFile = jest.mocked(fetchLessonFile);
const open = jest.mocked(content.open);
const list = jest.mocked(content.list);
const refresh = jest.mocked(content.refresh);

const routes = {
  _layout: RootLayout,
  index: HomeScreen,
  bookmarks: BookmarksRoute,
  'course/[id]': CourseRoute,
  'lesson/[id]': LessonRoute,
};

const published = readManifest(JSON.stringify(pack.manifest));
if (published === undefined) throw new Error('The starter pack has no list');

const settle = () => act(async () => void (await jest.advanceTimersByTimeAsync(0)));
const press = async (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const follow = async (name: string | RegExp) => {
  await fireEvent.press(screen.getByRole('link', { name }));
  await settle();
};
const bookmark = () => screen.getByRole('togglebutton', { name: 'Bookmark' });
/** Whether the button says that the lesson is bookmarked. */
const kept = () => bookmark().props.accessibilityState.checked;
const links = () => screen.getAllByRole('link').slice(1);

/** Starts the app at `url` with this progress saved. */
async function start(url: string, progress: { completed?: string[]; bookmarks?: string[] } = {}) {
  await AsyncStorage.setItem(PROGRESS_KEY, JSON.stringify(progress));
  await renderRouter(routes, { initialUrl: url });
  await settle();
}

const FIFO = 'os-page-replacement-fifo';
const LRU = 'os-page-replacement-lru';

// The tests run as a published build, and say so where they run as a development build.
const build = globalThis as unknown as { __DEV__: boolean };
const development = build.__DEV__;

beforeEach(() => {
  build.__DEV__ = false;
  open.mockResolvedValue({ kind: 'file', data: sample });
  list.mockResolvedValue({ kind: 'library', library: { ...published, checkedAt: null } });
  refresh.mockImplementation(() => new Promise(() => {}));
});

afterEach(async () => {
  build.__DEV__ = development;
  jest.useRealTimers();
  await act(async () => {
    await AsyncStorage.clear();
    await loadProgress();
  });
  fetchFile.mockReset();
  open.mockReset();
  list.mockReset();
  refresh.mockReset();
});

test('a lesson counts as done at Finish, not before, on every screen', async () => {
  await start('/');
  expect(screen.getByText('5 lessons')).toBeOnTheScreen();
  await follow(/Operating systems/);
  await follow(/^FIFO page replacement/);
  for (let step = 0; step < 3; step++) await press('Next');
  await press('Page 7');
  for (let step = 0; step < 4; step++) await press('Next');
  await settle();
  expect(await AsyncStorage.getItem(PROGRESS_KEY)).toBe('{}');

  await press('Finish');
  await settle();
  expect(JSON.parse((await AsyncStorage.getItem(PROGRESS_KEY)) ?? '')).toEqual({
    completed: [FIFO],
    bookmarks: [],
  });
  await press('Done');
  await settle();
  expect(screen).toHavePathname('/course/os');
  expect(screen.getByText('5 lessons, 1 done')).toBeOnTheScreen();
  expect(links()[0]).toHaveTextContent(/Done$/);
  expect(links()[1]).not.toHaveTextContent(/Done/);

  await follow('All courses');
  expect(screen.getByText('5 lessons, 1 done')).toBeOnTheScreen();
});

test('the first screen already shows the saved progress', async () => {
  // The read of the progress is held open: no screen may be drawn before it answers.
  const getItem = jest.mocked(AsyncStorage.getItem);
  const read = getItem.getMockImplementation()!;
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  getItem.mockImplementation(async (key) => {
    if (key === PROGRESS_KEY) await held;
    return read(key);
  });
  try {
    await start('/course/os', {
      completed: [FIFO, 'a-lesson-no-longer-listed'],
      bookmarks: [FIFO, LRU],
    });
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  } finally {
    await act(async () => release());
    getItem.mockImplementation(read);
  }
  await settle();
  expect(screen.getByText('5 lessons, 1 done')).toBeOnTheScreen();
  expect(links()[0]).toHaveTextContent(/Done, Bookmarked$/);
  expect(links()[2]).toHaveTextContent(/Bookmarked$/);
  expect(links()[2]).not.toHaveTextContent(/Done/);
});

test('the bookmark button keeps a lesson on the bookmarks screen, and takes it off', async () => {
  await start(`/lesson/${LRU}`);
  expect(kept()).toBe(false);
  await fireEvent.press(bookmark());
  expect(kept()).toBe(true);
  await settle();
  expect(JSON.parse((await AsyncStorage.getItem(PROGRESS_KEY)) ?? '').bookmarks).toEqual([LRU]);
  await fireEvent.press(bookmark());
  expect(kept()).toBe(false);
});

test('the bookmarks screen opens from home, lists the newest first, and goes back', async () => {
  await start('/', { completed: [LRU], bookmarks: [FIFO, 'a-lesson-no-longer-listed', LRU] });
  await follow('Bookmarks');
  expect(screen).toHavePathname('/bookmarks');
  expect(screen.getByRole('header', { name: 'Bookmarks' })).toBeOnTheScreen();
  expect(links()).toHaveLength(2);
  // Every lesson here is bookmarked, so the cards do not say it.
  expect(links()[0]).toHaveTextContent(/^LRU page replacement.*Done$/);
  expect(links()[1]).toHaveTextContent(/^FIFO page replacement/);

  // Taken off in the lesson, it is gone from the list on the way back.
  await follow(/^LRU page replacement/);
  expect(open).toHaveBeenCalledWith(LRU);
  await fireEvent.press(bookmark());
  await act(async () => router.back());
  await settle();
  expect(links()).toHaveLength(1);

  await follow('All courses');
  expect(screen).toHavePathname('/');
});

test('without bookmarks, the screen says how to add one', async () => {
  await start('/bookmarks');
  expect(screen.getByText(/^Nothing here yet\./)).toBeOnTheScreen();
  expect(links()).toHaveLength(0);
});

test('without a list, the bookmarks screen offers Reload', async () => {
  list.mockResolvedValue({ kind: 'unavailable' });
  await start('/bookmarks', { bookmarks: [FIFO] });
  expect(screen.getByText("The lessons can't be loaded")).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Reload' })).toBeOnTheScreen();
});

test('a development build keeps progress and bookmarks too, in preview mode', async () => {
  build.__DEV__ = true;
  const data = { ...sample, id: FIFO };
  fetchFile.mockResolvedValue({ kind: 'file', text: JSON.stringify(data), data });
  await start(`/lesson/${FIFO}?preview=1`);
  await fireEvent.press(bookmark());
  expect(kept()).toBe(true);
  for (let step = 0; step < 3; step++) await press('Next');
  await press('Page 7');
  for (let step = 0; step < 4; step++) await press('Next');
  await press('Finish');
  await settle();
  expect(JSON.parse((await AsyncStorage.getItem(PROGRESS_KEY)) ?? '')).toEqual({
    completed: [FIFO],
    bookmarks: [FIFO],
  });
  expect(open).not.toHaveBeenCalled();
});

test.each([
  ['course', '/course/os', {}],
  ['bookmark', '/bookmarks', { bookmarks: [LRU] }],
])('in development, a lesson from a %s card needs no preview server', async (_, url, saved) => {
  build.__DEV__ = true;
  await start(url, saved);
  await follow(/^LRU page replacement/);
  expect(screen.getByRole('header', { name: sample.title })).toBeOnTheScreen();
  expect(bookmark()).toBeOnTheScreen();
  expect(open).toHaveBeenCalledWith(LRU);
  expect(fetchFile).not.toHaveBeenCalled();
});

test('bookmarks that are not in the list are not called none', async () => {
  await start('/bookmarks', { bookmarks: ['a-lesson-no-longer-listed'] });
  const note = 'Your bookmarked lessons are not in the list right now.';
  expect(screen.getByText(note)).toBeOnTheScreen();
  expect(screen.queryByText(/^Nothing here yet\./)).toBeNull();
});
