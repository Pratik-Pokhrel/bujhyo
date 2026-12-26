import { renderHook } from '@testing-library/react-native';
import { Platform } from 'react-native';

import { useBrowserColorScheme } from '../useBrowserColorScheme';

// Jest runs as a phone, with no page: give the hook a stand-in for the browser's root element.
const page = globalThis as unknown as { document?: { documentElement: { style: { colorScheme?: string } } } };

beforeEach(() => {
  page.document = { documentElement: { style: {} } };
});

afterEach(() => {
  delete page.document;
  jest.restoreAllMocks();
});

test('on the web, gives the browser the colour set the app shows', async () => {
  jest.replaceProperty(Platform, 'OS', 'web');
  const { rerender } = await renderHook(
    ({ scheme }: { scheme: 'light' | 'dark' }) => useBrowserColorScheme(scheme),
    { initialProps: { scheme: 'dark' } },
  );
  expect(page.document?.documentElement.style.colorScheme).toBe('dark');

  await rerender({ scheme: 'light' });
  expect(page.document?.documentElement.style.colorScheme).toBe('light');
});

test('on a phone, leaves everything alone', async () => {
  expect(Platform.OS).not.toBe('web');
  await renderHook(() => useBrowserColorScheme('dark'));
  expect(page.document?.documentElement.style.colorScheme).toBeUndefined();
});
