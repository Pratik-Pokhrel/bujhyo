import { router } from 'expo-router';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import RootLayout from '@/app/_layout';
import HomeScreen from '@/app/index';
import LessonRoute from '@/app/lesson/[id]';
import sample from '@/lesson/dev-sample.json';
import * as source from '@/lesson/source';
import { fetchLessonFile, fetchLessonList } from '@/preview/client';

jest.mock('@/preview/client', () => ({
  ...jest.requireActual('@/preview/client'),
  fetchLessonFile: jest.fn(),
  fetchLessonList: jest.fn(),
}));
const fetchFile = jest.mocked(fetchLessonFile);
const fetchList = jest.mocked(fetchLessonList);

const routes = { _layout: RootLayout, index: HomeScreen, 'lesson/[id]': LessonRoute };

beforeEach(() => {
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
  jest.restoreAllMocks();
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
  });

  test('another id on the same screen loads that lesson', async () => {
    const other = { ...sample, id: 'other', title: 'Another lesson' };
    fetchFile.mockImplementation(async (id) => {
      const data = id === other.id ? other : sample;
      return { kind: 'file', text: JSON.stringify(data), data };
    });
    await renderRouter(routes, { initialUrl: '/lesson/dev-sample' });
    await screen.findByRole('header', { name: sample.title });

    // Changes the id without leaving the screen.
    await act(async () => router.setParams({ id: other.id }));
    expect(fetchFile).toHaveBeenLastCalledWith(other.id);
    expect(await screen.findByRole('header', { name: other.title })).toBeOnTheScreen();
  });

  test('says when no lesson file has that id, and Back goes home', async () => {
    await renderRouter(routes, { initialUrl: '/lesson/nothing-here' });
    expect(await screen.findByRole('header', { name: 'Lesson not found' })).toBeOnTheScreen();
    expect(
      screen.getByText('No lesson file on the preview server has the id "nothing-here".'),
    ).toBeOnTheScreen();

    await press('Back');
    expect(screen).toHavePathname('/');
  });
});

describe('/lesson/<id> in a published build', () => {
  test('finds no lesson until the content store exists, and Back goes home', () =>
    published(async () => {
      await renderRouter(routes, { initialUrl: '/lesson/nothing-here' });
      expect(screen.getByRole('header', { name: 'Lesson not found' })).toBeOnTheScreen();
      expect(screen.getByText('There is no lesson called "nothing-here".')).toBeOnTheScreen();
      expect(fetchFile).not.toHaveBeenCalled();

      await press('Back');
      expect(screen).toHavePathname('/');
      expect(screen.queryByRole('header', { name: 'Preview lessons' })).toBeNull();
      expect(fetchList).not.toHaveBeenCalled();
    }));

  test('plays a lesson it finds', () =>
    published(async () => {
      jest.spyOn(source, 'findLesson').mockReturnValue(sample);
      await renderRouter(routes, { initialUrl: '/lesson/dev-sample' });
      expect(screen.getByRole('header', { name: sample.title })).toBeOnTheScreen();
      expect(screen.getByText('Step 1 of 8')).toBeOnTheScreen();
    }));

  test('asks for a newer app when the lesson needs one', () =>
    published(async () => {
      jest.spyOn(source, 'findLesson').mockReturnValue({ id: 'later', minEngine: 99 });
      await renderRouter(routes, { initialUrl: '/lesson/later' });
      expect(
        screen.getByRole('header', { name: 'Update the app to see this lesson' }),
      ).toBeOnTheScreen();
    }));

  test('keeps the problem list of a broken lesson to development', () =>
    published(async () => {
      jest.spyOn(source, 'findLesson').mockReturnValue({ ...sample, minutes: 9 });
      await renderRouter(routes, { initialUrl: '/lesson/dev-sample' });
      expect(
        screen.getByRole('header', { name: "This lesson can't be opened" }),
      ).toBeOnTheScreen();
      expect(screen.queryByText(/^minutes: /)).toBeNull();
    }));
});
