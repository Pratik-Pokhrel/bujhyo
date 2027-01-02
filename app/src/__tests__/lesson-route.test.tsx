import { focusManager } from '@tanstack/react-query';
import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { AccessibilityInfo, AppState, type AppStateStatus } from 'react-native';

import RootLayout from '@/app/_layout';
import HomeScreen from '@/app/index';
import LessonRoute from '@/app/lesson/[id]';
import { content } from '@/content';
import type { Failure } from '@/content/store';
import { RELOAD_SHOWN } from '@/content/useAnswer';
import { REFRESH_EVERY } from '@/content/useRefresh';
import sample from '@/lesson/dev-sample.json';
import { fetchLessonFile, fetchLessonList } from '@/preview/client';

jest.mock('@/preview/client', () => ({
  ...jest.requireActual('@/preview/client'),
  fetchLessonFile: jest.fn(),
  fetchLessonList: jest.fn(),
}));
jest.mock('@/content', () => ({
  content: { open: jest.fn(), list: jest.fn(), refresh: jest.fn() },
}));
const open = jest.mocked(content.open);
const list = jest.mocked(content.list);
const refresh = jest.mocked(content.refresh);

const fetchFile = jest.mocked(fetchLessonFile);
const fetchList = jest.mocked(fetchLessonList);

const routes = { _layout: RootLayout, index: HomeScreen, 'lesson/[id]': LessonRoute };

beforeEach(() => {
  list.mockResolvedValue({ kind: 'unavailable' });
  fetchList.mockResolvedValue({
    kind: 'list',
    list: {
      lessons: [
        { id: sample.id, title: sample.title, course: 'os', status: 'draft', path: 'os/dev-sample.json' },
      ],
      problems: [],
    },
  });
  fetchFile.mockImplementation(async (id) =>
    id === sample.id ? { kind: 'file', text: JSON.stringify(sample), data: sample } : { kind: 'missing' },
  );
});

afterEach(() => {
  fetchFile.mockReset();
  fetchList.mockReset();
  open.mockReset();
  list.mockReset();
  refresh.mockReset();
  focusManager.setFocused(undefined);
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const press = async (name: string) => fireEvent.press(screen.getByRole('button', { name }));

/** Renders as a published build, where __DEV__ is false. */
async function published(test: () => Promise<void>) {
  const build = globalThis as unknown as { __DEV__: boolean };
  const development = build.__DEV__;
  build.__DEV__ = false;
  try {
    await test();
  } finally {
    build.__DEV__ = development;
  }
}

describe('/lesson/<id> in development (preview mode)', () => {
  test('the home screen lists the preview lessons and opens one', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(await screen.findByText(sample.title));
    expect(screen).toHavePathname('/lesson/dev-sample');
    expect(await screen.findByRole('header', { name: sample.title })).toBeOnTheScreen();
    expect(fetchFile).toHaveBeenCalledWith('dev-sample');
  });

  test('Done at the end of the lesson goes back to where the learner came from', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(await screen.findByText(sample.title));
    await screen.findByText('Step 1 of 8');
    for (let step = 0; step < 3; step++) await press('Next');
    await press('Page 7');
    for (let step = 0; step < 4; step++) await press('Next');
    await press('Finish');
    await press('Done');
    expect(screen).toHavePathname('/');
    expect(refresh).not.toHaveBeenCalled();
  });

  test('another id on the same screen loads that lesson', async () => {
    const other = { ...sample, id: 'other', title: 'Another lesson' };
    fetchFile.mockImplementation(async (id) => {
      const data = id === other.id ? other : sample;
      return { kind: 'file', text: JSON.stringify(data), data };
    });
    await renderRouter(routes, { initialUrl: '/lesson/dev-sample?preview=1' });
    await screen.findByRole('header', { name: sample.title });

    // Changes the id without leaving the screen.
    await act(async () => router.setParams({ id: other.id }));
    expect(fetchFile).toHaveBeenLastCalledWith(other.id);
    expect(await screen.findByRole('header', { name: other.title })).toBeOnTheScreen();
  });

  test('says when no lesson file has that id, and Back goes home', async () => {
    await renderRouter(routes, { initialUrl: '/lesson/nothing-here?preview=1' });
    expect(await screen.findByRole('header', { name: 'Lesson not found' })).toBeOnTheScreen();
    expect(
      screen.getByText('No lesson file on the preview server has the id "nothing-here".'),
    ).toBeOnTheScreen();

    await press('Back');
    expect(screen).toHavePathname('/');
  });
});

describe('/lesson/<id> in a published build', () => {
  beforeEach(() => {
    refresh.mockResolvedValue({ ok: true, failed: [] });
  });

  test('plays the lesson from the content store, never from preview mode', () =>
    published(async () => {
      open.mockResolvedValue({ kind: 'file', data: sample });
      await renderRouter(routes, { initialUrl: '/lesson/dev-sample' });
      expect(await screen.findByRole('header', { name: sample.title })).toBeOnTheScreen();
      expect(screen.getByText('Step 1 of 8')).toBeOnTheScreen();
      expect(open).toHaveBeenCalledWith('dev-sample');
      // Once per start, not once per screen.
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(fetchFile).not.toHaveBeenCalled();
    }));

  test('ignores the preview mark in the address', () =>
    published(async () => {
      open.mockResolvedValue({ kind: 'file', data: sample });
      await renderRouter(routes, { initialUrl: '/lesson/dev-sample?preview=1' });
      expect(await screen.findByRole('header', { name: sample.title })).toBeOnTheScreen();
      expect(open).toHaveBeenCalledWith('dev-sample');
      expect(fetchFile).not.toHaveBeenCalled();
    }));

  test('says when there is no such lesson, and Back goes home', () =>
    published(async () => {
      open.mockResolvedValue({ kind: 'missing' });
      await renderRouter(routes, { initialUrl: '/lesson/nothing-here' });
      expect(await screen.findByRole('header', { name: 'Lesson not found' })).toBeOnTheScreen();
      expect(screen.getByText('There is no lesson called "nothing-here".')).toBeOnTheScreen();

      await press('Back');
      expect(screen).toHavePathname('/');
      expect(screen.queryByRole('header', { name: 'Preview lessons' })).toBeNull();
      expect(fetchList).not.toHaveBeenCalled();
    }));

  test.each<[Failure, string, string]>([
    [
      'unreachable',
      "This lesson isn't on your device yet",
      "The lesson site can't be reached right now. Check your connection, sign in if the Wi-Fi " +
        'asks you to, then press Reload.',
    ],
    [
      'damaged',
      'The download was damaged',
      'It is not the lesson as it was published, so it was not used. Press Reload to try again.',
    ],
    [
      'storage',
      "The lesson can't be saved",
      'Your device may be out of space. Free some, then press Reload.',
    ],
  ])('%s: says what to do, and Reload tries again', (reason, heading, detail) =>
    published(async () => {
      open.mockResolvedValueOnce({ kind: 'unavailable', reason });
      open.mockResolvedValueOnce({ kind: 'file', data: sample });
      await renderRouter(routes, { initialUrl: '/lesson/dev-sample' });
      await screen.findByRole('header', { name: heading });
      expect(screen.getByText(detail)).toBeOnTheScreen();
      await press('Reload');
      expect(await screen.findByRole('header', { name: sample.title })).toBeOnTheScreen();
    }),
  );

  test('keeps Reload while it loads, starts one load for two presses, then focuses', () =>
    published(async () => {
      const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockClear();
      let answer: (value: Awaited<ReturnType<typeof content.open>>) => void = () => {};
      open.mockResolvedValueOnce({ kind: 'unavailable', reason: 'unreachable' });
      open.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
      await renderRouter(routes, { initialUrl: '/lesson/dev-sample' });
      await screen.findByRole('header', { name: "This lesson isn't on your device yet" });
      expect(screen.getByTestId('announcements').props.accessibilityLiveRegion).toBe('polite');

      await press('Reload');
      expect(
        await screen.findByRole('header', { name: 'Loading the lesson' }),
      ).toBeOnTheScreen();
      await press('Reload');
      expect(open).toHaveBeenCalledTimes(2);
      expect(focus).not.toHaveBeenCalled();

      await act(async () => answer({ kind: 'file', data: sample }));
      await screen.findByRole('header', { name: sample.title });
      expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
    }));

  test('a Reload that fails at once still shows that it loads; a first load is not delayed', () =>
    published(async () => {
      const wait = (milliseconds: number) =>
        act(async () => void (await jest.advanceTimersByTimeAsync(milliseconds)));
      const failed = { name: "This lesson isn't on your device yet" };
      const loading = { name: 'Loading the lesson' };
      open.mockResolvedValue({ kind: 'unavailable', reason: 'unreachable' });
      await renderRouter(routes, { initialUrl: '/lesson/dev-sample' });
      await wait(RELOAD_SHOWN / 5);
      expect(screen.getByRole('header', failed)).toBeOnTheScreen();

      await press('Reload');
      await wait(RELOAD_SHOWN - 100);
      expect(screen.getByRole('header', loading)).toBeOnTheScreen();
      await wait(200);
      expect(screen.getByRole('header', failed)).toBeOnTheScreen();
    }));

  test('a Reload that ends in a message without Reload moves the focus to its title', () =>
    published(async () => {
      const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockClear();
      open.mockResolvedValueOnce({ kind: 'unavailable', reason: 'unreachable' });
      open.mockResolvedValue({ kind: 'missing' });
      await renderRouter(routes, { initialUrl: '/lesson/dev-sample' });
      await screen.findByRole('header', { name: "This lesson isn't on your device yet" });
      await press('Reload');
      expect(focus).not.toHaveBeenCalled();
      await screen.findByRole('header', { name: 'Lesson not found' });
      expect(focus).toHaveBeenCalledWith(expect.anything(), 'focus');
    }));

  test('does not move the focus to a message on a first load', () =>
    published(async () => {
      const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockClear();
      open.mockResolvedValue({ kind: 'missing' });
      await renderRouter(routes, { initialUrl: '/lesson/dev-sample' });
      await screen.findByRole('header', { name: 'Lesson not found' });
      expect(focus).not.toHaveBeenCalled();
    }));

  test('does not move the focus on a first load, which has no Reload', () =>
    published(async () => {
      const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockClear();
      let answer: (value: Awaited<ReturnType<typeof content.open>>) => void = () => {};
      open.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
      await renderRouter(routes, { initialUrl: '/lesson/dev-sample' });
      await screen.findByRole('header', { name: 'Loading the lesson' });
      expect(screen.queryByRole('button', { name: 'Reload' })).toBeNull();
      await act(async () => answer({ kind: 'file', data: sample }));
      await screen.findByRole('header', { name: sample.title });
      expect(focus).not.toHaveBeenCalled();
    }));

  test.each<[string, Awaited<ReturnType<typeof content.open>>]>([
    ['the content store says so', { kind: 'newer' }],
    ['the file itself says so', { kind: 'file', data: { id: 'later', minEngine: 99 } }],
  ])('asks for a newer app when %s', (_, answer) =>
    published(async () => {
      open.mockResolvedValue(answer);
      await renderRouter(routes, { initialUrl: '/lesson/later' });
      expect(
        await screen.findByRole('header', { name: 'Update the app to see this lesson' }),
      ).toBeOnTheScreen();
    }),
  );

  test('keeps the problem list of a broken lesson to development', () =>
    published(async () => {
      open.mockResolvedValue({ kind: 'file', data: { ...sample, minutes: 9 } });
      await renderRouter(routes, { initialUrl: '/lesson/dev-sample' });
      expect(
        await screen.findByRole('header', { name: "This lesson can't be opened" }),
      ).toBeOnTheScreen();
      expect(screen.queryByText(/^minutes: /)).toBeNull();
    }));
});

describe('refreshing the lessons', () => {
  const wait = (milliseconds: number) =>
    act(async () => void (await jest.advanceTimersByTimeAsync(milliseconds)));

  beforeEach(() => {
    open.mockResolvedValue({ kind: 'file', data: sample });
    refresh.mockResolvedValue({ ok: true, failed: [] });
  });

  test('a failed refresh is tried again without a restart', () =>
    published(async () => {
      refresh.mockResolvedValueOnce({ ok: false, reason: 'unreachable' });
      await renderRouter(routes, { initialUrl: '/' });
      await wait(0);
      expect(refresh).toHaveBeenCalledTimes(1);
      await wait(2000);
      expect(refresh).toHaveBeenCalledTimes(2);
    }));

  test('a refresh that leaves a lesson behind is tried again', () =>
    published(async () => {
      refresh.mockResolvedValueOnce({ ok: true, failed: ['os-a'] });
      await renderRouter(routes, { initialUrl: '/' });
      await wait(0);
      expect(refresh).toHaveBeenCalledTimes(1);
      await wait(2000);
      expect(refresh).toHaveBeenCalledTimes(2);
    }));

  test('coming back to the app checks again once the last check is old', () =>
    published(async () => {
      const listen = jest.spyOn(AppState, 'addEventListener');
      await renderRouter(routes, { initialUrl: '/' });
      await wait(0);
      const change = async (state: AppStateStatus) =>
        act(async () => {
          for (const [type, listener] of listen.mock.calls) {
            if (type === 'change') listener(state);
          }
        });

      // Back at once: nothing to do.
      await change('background');
      await change('active');
      await wait(0);
      expect(refresh).toHaveBeenCalledTimes(1);

      await change('background');
      await wait(REFRESH_EVERY + 1000);
      expect(refresh).toHaveBeenCalledTimes(1);
      await change('active');
      await wait(0);
      expect(refresh).toHaveBeenCalledTimes(2);
    }));

  test('a development build never refreshes', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await wait(REFRESH_EVERY * 2);
    expect(refresh).not.toHaveBeenCalled();
  });
});
