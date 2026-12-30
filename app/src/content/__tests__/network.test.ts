import { Platform } from 'react-native';

import app from '../../../app.json';
import { contentAddress, DOWNLOAD_TIMEOUT, network, SITE_FOLDER } from '../network';

const realFetch = globalThis.fetch;
const fetchMock = jest.fn();
beforeEach(() => {
  fetchMock.mockReset();
  globalThis.fetch = fetchMock;
});
afterEach(() => {
  globalThis.fetch = realFetch;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

test('the lessons are beside the web app, and a phone uses the full address', () => {
  expect(SITE_FOLDER).toBe(app.expo.experiments.baseUrl);
  expect(contentAddress()).toBe('https://pratik-pokhrel.github.io/bujhyo/content/');
  jest.replaceProperty(Platform, 'OS', 'web');
  expect(contentAddress()).toBe('/bujhyo/content/');
});

test('gives the text of a file, asking past the cache only for a fresh one', async () => {
  fetchMock.mockImplementation(async () => ({ ok: true, text: async () => 'body' }));
  expect(await network.get('lessons/a.v1.json')).toBe('body');
  expect(fetchMock.mock.calls[0][0]).toBe(`${contentAddress()}lessons/a.v1.json`);
  expect(fetchMock.mock.calls[0][1].cache).toBeUndefined();
  await network.get('manifest.json', { fresh: true });
  // Not 'no-cache': that gets a damaged copy back when the site answers "not changed".
  expect(fetchMock.mock.calls[1][1]).toMatchObject({
    cache: 'reload',
    headers: { 'Cache-Control': 'no-cache' },
  });
});

test('gives nothing for an error page or without a connection', async () => {
  fetchMock.mockResolvedValueOnce({ ok: false, text: async () => 'Not found' });
  expect(await network.get('a')).toBeUndefined();
  fetchMock.mockRejectedValueOnce(new Error('Network request failed'));
  expect(await network.get('a')).toBeUndefined();
});

test('gives up on a site that does not answer', async () => {
  jest.useFakeTimers();
  fetchMock.mockImplementation(
    (_: string, { signal }: { signal: AbortSignal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(new Error('aborted')));
      }),
  );
  const answer = network.get('a');
  jest.advanceTimersByTime(DOWNLOAD_TIMEOUT);
  expect(await answer).toBeUndefined();
});
