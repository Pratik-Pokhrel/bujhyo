import { fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import RootLayout from '@/app/_layout';
import HomeScreen from '@/app/index';
import LessonRoute from '@/app/lesson/[id]';
import sample from '@/lesson/dev-sample.json';
import * as source from '@/lesson/source';

const routes = { _layout: RootLayout, index: HomeScreen, 'lesson/[id]': LessonRoute };

afterEach(() => {
  jest.restoreAllMocks();
});

describe('/lesson/<id>', () => {
  test('the home screen links to the sample lesson in development', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(screen.getByText('Open the sample lesson'));
    expect(screen).toHavePathname('/lesson/dev-sample');
    expect(screen.getByRole('header', { name: sample.title })).toBeOnTheScreen();
  });

  test('Done at the end of the lesson goes back to where the learner came from', async () => {
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(screen.getByText('Open the sample lesson'));
    const press = async (name: string) =>
      fireEvent.press(screen.getByRole('button', { name }));
    for (let step = 0; step < 3; step++) await press('Next');
    await press('Page 7');
    for (let step = 0; step < 4; step++) await press('Next');
    await press('Finish');
    await press('Done');
    expect(screen).toHavePathname('/');
  });

  test('says when no lesson has that id, and Back goes home', async () => {
    await renderRouter(routes, { initialUrl: '/lesson/nothing-here' });
    expect(screen.getByRole('header', { name: 'Lesson not found' })).toBeOnTheScreen();
    expect(screen.getByText('There is no lesson called "nothing-here".')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(screen).toHavePathname('/');
  });

  test('asks for a newer app when the lesson needs one', async () => {
    jest.spyOn(source, 'findLesson').mockReturnValue({ id: 'later', minEngine: 99 });
    await renderRouter(routes, { initialUrl: '/lesson/later' });
    expect(
      screen.getByRole('header', { name: 'Update the app to see this lesson' }),
    ).toBeOnTheScreen();
  });

  test('lists what is wrong with a broken lesson in development', async () => {
    jest.spyOn(source, 'findLesson').mockReturnValue({ ...sample, minutes: 9 });
    await renderRouter(routes, { initialUrl: '/lesson/dev-sample' });
    expect(screen.getByRole('header', { name: "This lesson can't be opened" })).toBeOnTheScreen();
    expect(screen.getByText(/^minutes: /)).toBeOnTheScreen();
  });

  test('keeps the problem list out of a published build', async () => {
    jest.spyOn(source, 'findLesson').mockReturnValue({ ...sample, minutes: 9 });
    const build = globalThis as unknown as { __DEV__: boolean };
    const development = build.__DEV__;
    build.__DEV__ = false;
    try {
      await renderRouter(routes, { initialUrl: '/lesson/dev-sample' });
      expect(screen.getByRole('header', { name: "This lesson can't be opened" })).toBeOnTheScreen();
      expect(screen.queryByText(/^minutes: /)).toBeNull();
    } finally {
      build.__DEV__ = development;
    }
  });
});
