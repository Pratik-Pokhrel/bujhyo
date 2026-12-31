import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';
import { Linking } from 'react-native';

import RootLayout from '@/app/_layout';
import AboutScreen from '@/app/about';
import HomeScreen from '@/app/index';
import { content } from '@/content';
import type { LibraryAnswer } from '@/content/store';

jest.mock('@/content', () => ({ content: { list: jest.fn(), refresh: jest.fn() } }));
// Under Jest there is no app config to read the version from.
jest.mock('expo-constants', () => {
  const actual = jest.requireActual('expo-constants');
  const config = { expoConfig: { value: { version: '2.3.4' } } };
  return { ...actual, __esModule: true, default: Object.create(actual.default, config) };
});
const list = jest.mocked(content.list);
const refresh = jest.mocked(content.refresh);

const routes = { _layout: RootLayout, index: HomeScreen, about: AboutScreen };
const library = (checkedAt: number | null): LibraryAnswer => ({
  kind: 'library',
  library: { courses: [], lessons: [], checkedAt },
});
const settle = () => act(async () => void (await jest.advanceTimersByTimeAsync(0)));

// Only a published build refreshes its lessons.
const build = globalThis as unknown as { __DEV__: boolean };
const development = build.__DEV__;

beforeEach(() => {
  build.__DEV__ = false;
  list.mockResolvedValue(library(null));
  refresh.mockImplementation(() => new Promise(() => {}));
});

afterEach(() => {
  build.__DEV__ = development;
  list.mockReset();
  refresh.mockReset();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('opens from the home screen, and goes back to it', async () => {
  await renderRouter(routes, { initialUrl: '/' });
  await settle();
  await fireEvent.press(screen.getByRole('link', { name: 'About' }));
  await settle();
  expect(screen).toHavePathname('/about');
  expect(screen.getByRole('header', { name: 'About' })).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('link', { name: 'All courses' }));
  await settle();
  expect(screen).toHavePathname('/');
});

test('shows the new time when a refresh ends while it is open', async () => {
  let finish: (result: Awaited<ReturnType<typeof content.refresh>>) => void = () => {};
  refresh.mockImplementation(() => new Promise((resolve) => (finish = resolve)));
  await renderRouter(routes, { initialUrl: '/about' });
  await settle();
  expect(screen.getByText(/^Not checked for new lessons yet\./)).toBeOnTheScreen();

  list.mockResolvedValue(library(new Date(2026, 11, 31, 14, 5).getTime()));
  await act(async () => finish({ ok: true, failed: [] }));
  await settle();
  expect(screen.getByText(/^Last checked for new lessons: 31 December 2026/)).toBeOnTheScreen();
  expect(screen.queryByText(/^Not checked for new lessons yet\./)).toBeNull();
});

test('gives the version of the app, and opens the licence and the code outside it', async () => {
  const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue();
  await renderRouter(routes, { initialUrl: '/about' });
  await settle();
  expect(screen.getByText('Version 2.3.4')).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole('link', { name: 'Read the lesson licence' }));
  expect(openURL).toHaveBeenLastCalledWith('https://creativecommons.org/licenses/by-sa/4.0/');
  await fireEvent.press(screen.getByRole('link', { name: 'See the code on GitHub' }));
  expect(openURL).toHaveBeenLastCalledWith('https://github.com/Pratik-Pokhrel/bujhyo');
  expect(screen).toHavePathname('/about');
});

test('says that a backup of the phone may hold what the app saves', async () => {
  // Android backs up the data of an app unless app.json turns that off (android.allowBackup).
  await renderRouter(routes, { initialUrl: '/about' });
  await settle();
  expect(screen.getByText(/on this device, and in your phone's own backup/)).toBeOnTheScreen();
});
