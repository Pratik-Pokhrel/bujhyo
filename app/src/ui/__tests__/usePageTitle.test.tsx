import { router, type Href } from 'expo-router';
import { act, renderRouter } from 'expo-router/testing-library';
import { Platform } from 'react-native';

import { usePageTitle } from '../usePageTitle';

// Jest runs as a phone, with no page: give the hook a stand-in for the browser's title.
const page = globalThis as unknown as { document?: { title: string } };

const Home = () => null;
const Course = () => {
  usePageTitle('A course');
  return null;
};
const Lesson = () => {
  usePageTitle('A lesson');
  return null;
};
const routes = { index: Home, course: Course, lesson: Lesson };
const go = (move: () => void) => act(async () => move());

beforeEach(() => {
  page.document = { title: 'Bujhyo?' };
});

afterEach(() => {
  delete page.document;
  jest.restoreAllMocks();
});

test('on the web, names the page after the screen in front', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  await renderRouter(routes, { initialUrl: '/' });
  await go(() => router.push('/course' as Href));
  expect(page.document?.title).toBe('A course - Bujhyo?');
  await go(() => router.push('/lesson' as Href));
  expect(page.document?.title).toBe('A lesson - Bujhyo?');
  await go(() => router.back());
  expect(page.document?.title).toBe('A course - Bujhyo?');
  await go(() => router.back());
  expect(page.document?.title).toBe('Bujhyo?');
});

test('on a phone, leaves everything alone', async () => {
  expect(Platform.OS).not.toBe('web');
  await renderRouter(routes, { initialUrl: '/course' });
  expect(page.document?.title).toBe('Bujhyo?');
});

test('a screen that leaves does not take away a title set after its own', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  await renderRouter(routes, { initialUrl: '/course' });
  page.document!.title = 'The next screen - Bujhyo?';
  await go(() => router.push('/' as Href));
  expect(page.document?.title).toBe('The next screen - Bujhyo?');
});
