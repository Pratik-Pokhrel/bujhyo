import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { AccessibilityInfo } from 'react-native';

import RootLayout from '@/app/_layout';
import CourseRoute from '@/app/course/[id]';
import HomeScreen from '@/app/index';
import LessonRoute from '@/app/lesson/[id]';
import { content } from '@/content';
import { readManifest, type ListedLesson } from '@/content/manifest';
import type { LibraryAnswer } from '@/content/store';
import { RELOAD_SHOWN } from '@/content/useAnswer';
import { REFRESH_EVERY } from '@/content/useRefresh';
import sample from '@/lesson/dev-sample.json';

import pack from '../../assets/starter/pack.json';

jest.mock('@/content', () => ({
  content: { open: jest.fn(), list: jest.fn(), refresh: jest.fn() },
}));
const open = jest.mocked(content.open);
const list = jest.mocked(content.list);
const refresh = jest.mocked(content.refresh);

const routes = {
  _layout: RootLayout,
  index: HomeScreen,
  'course/[id]': CourseRoute,
  'lesson/[id]': LessonRoute,
};

const published = readManifest(JSON.stringify(pack.manifest));
if (published === undefined) throw new Error('The starter pack has no list');

const library = (
  lessons: ListedLesson[] = published.lessons,
  courses = published.courses,
): LibraryAnswer => ({ kind: 'library', library: { courses, lessons, checkedAt: null } });

/** Moves the clock, and lets what was waiting for it draw. */
const wait = (milliseconds: number) =>
  act(async () => void (await jest.advanceTimersByTimeAsync(milliseconds)));
const press = async (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const header = (name: string) => screen.getByRole('header', { name });

// These screens list the published lessons in a published build, where __DEV__ is false.
const build = globalThis as unknown as { __DEV__: boolean };
const development = build.__DEV__;

beforeEach(() => {
  build.__DEV__ = false;
  open.mockResolvedValue({ kind: 'file', data: sample });
  list.mockResolvedValue(library());
  refresh.mockResolvedValue({ ok: true, failed: [] });
});

afterEach(() => {
  build.__DEV__ = development;
  open.mockReset();
  list.mockReset();
  refresh.mockReset();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('from the home screen to a course, a lesson, and back', async () => {
  await renderRouter(routes, { initialUrl: '/' });
  await wait(0);
  expect(header('Courses')).toBeOnTheScreen();
  expect(screen.getByText('5 lessons')).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole('link', { name: /Operating systems/ }));
  expect(screen).toHavePathname('/course/os');
  expect(header('Operating systems')).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole('link', { name: /^LRU page replacement/ }));
  await wait(0);
  expect(screen).toHavePathname('/lesson/os-page-replacement-lru');
  expect(open).toHaveBeenCalledWith('os-page-replacement-lru');
  expect(header(sample.title)).toBeOnTheScreen();

  await act(async () => router.back());
  expect(screen).toHavePathname('/course/os');
});

test('a course shows its lessons in an order to learn them, with what to start with', async () => {
  await renderRouter(routes, { initialUrl: '/course/os' });
  await wait(0);
  const lessons = screen.getAllByRole('link').slice(1);
  expect(lessons).toHaveLength(5);
  const names = [
    'FIFO page replacement',
    'Optimal page replacement',
    'LRU page replacement',
    "Belady's anomaly",
    'Round robin scheduling',
  ];
  names.forEach((name, index) => {
    expect(lessons[index]).toHaveTextContent(new RegExp(`^${name}`));
  });
  expect(lessons[0]).not.toHaveTextContent(/Start with/);
  expect(lessons[0]).toHaveTextContent(/FIFO removes the page that arrived first\.4 minutes$/);
  expect(lessons[2]).toHaveTextContent(
    /Start with: FIFO page replacement, Optimal page replacement$/,
  );
});

test('All courses goes back to the home screen, also after a direct link', async () => {
  await renderRouter(routes, { initialUrl: '/course/os' });
  await wait(0);
  await fireEvent.press(screen.getByRole('link', { name: 'All courses' }));
  await wait(0);
  expect(screen).toHavePathname('/');
  expect(header('Courses')).toBeOnTheScreen();
});

test('counts one lesson and one minute as one, and leaves out an empty course', async () => {
  const only = { ...published.lessons[1], minutes: 1 };
  const empty = { id: 'db', title: 'Databases' };
  list.mockResolvedValue(library([only], [...published.courses, empty]));
  await renderRouter(routes, { initialUrl: '/' });
  await wait(0);
  expect(screen.getByText('1 lesson')).toBeOnTheScreen();
  expect(screen.queryByText('Databases')).toBeNull();
  await fireEvent.press(screen.getByRole('link', { name: /Operating systems/ }));
  expect(screen.getByText('1 minute')).toBeOnTheScreen();
});

test('says when there is no such course, and Back goes home', async () => {
  await renderRouter(routes, { initialUrl: '/course/nothing-here' });
  await wait(0);
  expect(header('Course not found')).toBeOnTheScreen();
  expect(screen.getByText('There is no course called "nothing-here".')).toBeOnTheScreen();
  await press('Back');
  expect(screen).toHavePathname('/');
});

test('a refresh that brings a new lesson adds it to the open screen', async () => {
  const [added, ...earlier] = published.lessons;
  list.mockResolvedValue(library(earlier));
  let finish: (result: Awaited<ReturnType<typeof content.refresh>>) => void = () => {};
  refresh.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  await renderRouter(routes, { initialUrl: '/course/os' });
  await wait(0);
  expect(screen.getByText('4 lessons')).toBeOnTheScreen();

  // Also when another lesson could not be downloaded.
  list.mockResolvedValue(library([added, ...earlier]));
  await act(async () => finish({ ok: true, failed: ['os-other'] }));
  await wait(0);
  expect(screen.getByText('5 lessons')).toBeOnTheScreen();
  expect(header('Operating systems')).toBeOnTheScreen();
});

test('a course that a refresh withdraws while its page is open is not found', async () => {
  let finish: (result: Awaited<ReturnType<typeof content.refresh>>) => void = () => {};
  refresh.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  await renderRouter(routes, { initialUrl: '/course/os' });
  await wait(0);
  expect(header('Operating systems')).toBeOnTheScreen();

  list.mockResolvedValue(library([], []));
  await act(async () => finish({ ok: true, failed: [] }));
  await wait(0);
  expect(header('Course not found')).toBeOnTheScreen();
});

test('says to update the app when the list has no course to show', async () => {
  list.mockResolvedValue(library(published.lessons, []));
  await renderRouter(routes, { initialUrl: '/' });
  await wait(0);
  expect(screen.getByText('Update the app to see the lessons.')).toBeOnTheScreen();
});

test('a refresh that finds nothing new does not hide the list while it is read again', async () => {
  await renderRouter(routes, { initialUrl: '/' });
  await wait(0);
  list.mockImplementation(() => new Promise(() => {}));
  await wait(REFRESH_EVERY + 1000);
  expect(refresh).toHaveBeenCalledTimes(2);
  expect(list.mock.calls.length).toBeGreaterThan(1);
  expect(screen.getByText('5 lessons')).toBeOnTheScreen();
});

describe.each([
  { url: '/', name: 'the home screen', found: 'Courses' },
  { url: '/course/os', name: 'a course', found: 'Operating systems' },
])('without a list, $name', ({ url, found }) => {
  test('says that it loads, then what to do, and Reload brings the list', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockClear();
    let answer: (value: LibraryAnswer) => void = () => {};
    list.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    refresh.mockImplementation(() => new Promise(() => {}));
    await renderRouter(routes, { initialUrl: url });
    await wait(0);
    expect(screen.getByText('Loading the lessons')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull();

    await act(async () => answer({ kind: 'unavailable' }));
    await wait(0);
    expect(screen.getByText("The lessons can't be loaded")).toBeOnTheScreen();
    expect(screen.getByText(/^The lesson site can't be reached right now\./)).toBeOnTheScreen();
    expect(screen.getByTestId('announcements').props.accessibilityLiveRegion).toBe('polite');

    // It shows for a moment that it loads, also when the answer is there at once.
    await press('Reload');
    await act(async () => answer(library()));
    await wait(RELOAD_SHOWN - 100);
    expect(screen.getByText('Loading the lessons')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Reload' })).toBeOnTheScreen();
    expect(focus).not.toHaveBeenCalled();
    await wait(200);
    expect(header(found)).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull();
    expect(screen.queryByText('Loading the lessons')).toBeNull();
    expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
  });

  /** Opens without a list; `bring` then has a background refresh bring it. */
  async function unavailable() {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockClear();
    list.mockResolvedValue({ kind: 'unavailable' });
    let finish: (result: Awaited<ReturnType<typeof content.refresh>>) => void = () => {};
    refresh.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
    await renderRouter(routes, { initialUrl: url });
    await wait(0);
    const bring = async () => {
      list.mockResolvedValue(library());
      await act(async () => finish({ ok: true, failed: [] }));
      await wait(0);
      expect(header(found)).toBeOnTheScreen();
    };
    const reload = () => screen.getByRole('button', { name: 'Reload' });
    return { focus, bring, reload };
  }

  test('leaves the focus alone when a list comes after a Reload that failed', async () => {
    const { focus, bring, reload } = await unavailable();
    await fireEvent(reload(), 'focus');
    await press('Reload');
    await wait(RELOAD_SHOWN + 100);
    expect(screen.getByText("The lessons can't be loaded")).toBeOnTheScreen();
    await fireEvent(reload(), 'blur');
    await bring();
    expect(focus).not.toHaveBeenCalled();
  });

  test('moves the focus to the title when Reload had it as the list came', async () => {
    const { focus, bring, reload } = await unavailable();
    await fireEvent(reload(), 'focus');
    await bring();
    expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
  });

  test('counts a Reload that a refresh cuts off and starts again', async () => {
    const { focus, bring } = await unavailable();
    list.mockImplementation(() => new Promise(() => {}));
    await press('Reload');
    await wait(0);
    // The newer list is not held back: only the press was.
    await bring();
    expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
  });
});
