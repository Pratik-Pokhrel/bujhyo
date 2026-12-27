import { Platform } from 'react-native';

import {
  fetchLessonFile,
  fetchLessonList,
  hostOf,
  previewAddress,
  PREVIEW_TIMEOUT,
} from '../client';

// The dev server address that `npx expo start` gives Expo Go and development builds.
const mockConstants: { expoConfig: { hostUri?: string } | null } = {
  expoConfig: { hostUri: '192.168.1.5:8081' },
};
jest.mock('expo-constants', () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return mockConstants.expoConfig;
    },
  },
}));

const fetchMock = jest.fn();
const realFetch = globalThis.fetch;

beforeEach(() => {
  mockConstants.expoConfig = { hostUri: '192.168.1.5:8081' };
  globalThis.fetch = fetchMock;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  fetchMock.mockReset();
  jest.restoreAllMocks();
  jest.useRealTimers();
});

/** An answer from the preview server. */
const answer = (status: number, body: string) => ({ status, text: async () => body });

const sample = { id: 'os-a', title: 'Lesson A' };

describe('the address of the preview server', () => {
  test('is the host of the dev server, on the preview port', () => {
    expect(previewAddress()).toBe('http://192.168.1.5:8090');
  });

  test('is unknown when no dev server set it', () => {
    mockConstants.expoConfig = {};
    expect(previewAddress()).toBeUndefined();
    mockConstants.expoConfig = null;
    expect(previewAddress()).toBeUndefined();
  });

  test('on the web, is the host of the page', () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    const page = globalThis as unknown as { location?: { host: string } };
    try {
      page.location = { host: 'localhost:8081' };
      expect(previewAddress()).toBe('http://localhost:8090');
      page.location = { host: '[::1]:8081' };
      expect(previewAddress()).toBe('http://[::1]:8090');
    } finally {
      delete page.location;
    }
  });

  test('takes the host out of an address with or without a port', () => {
    expect(hostOf('192.168.1.5:8081')).toBe('192.168.1.5');
    expect(hostOf('[fe80::1]:8081')).toBe('fe80::1');
    expect(hostOf('laptop.local')).toBe('laptop.local');
    expect(hostOf('laptop.local/path')).toBe('laptop.local');
    expect(hostOf('')).toBeUndefined();
    expect(hostOf(undefined)).toBeUndefined();
  });
});

describe('a lesson file from the preview server', () => {
  test('comes as written, with what it holds, and never from a cache', async () => {
    const text = JSON.stringify(sample, null, 2);
    fetchMock.mockResolvedValue(answer(200, text));

    expect(await fetchLessonFile('os a/é')).toEqual({ kind: 'file', text, data: sample });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://192.168.1.5:8090/lessons/os%20a%2F%C3%A9',
      expect.objectContaining({ cache: 'no-store', signal: expect.any(AbortSignal) }),
    );
  });

  test('is missing when the server has no file with the id', async () => {
    fetchMock.mockResolvedValue(answer(404, '{"error":"no lesson file has the id \\"os-b\\""}'));
    expect(await fetchLessonFile('os-b')).toEqual({ kind: 'missing' });
  });

  test('is broken, with the reason the server gives, when the server cannot send it', async () => {
    fetchMock.mockResolvedValue(answer(422, '{"error":"os/os-a.json: cannot read JSON (oops)"}'));
    expect(await fetchLessonFile('os-a')).toEqual({
      kind: 'broken',
      problem: 'os/os-a.json: cannot read JSON (oops)',
    });

    fetchMock.mockResolvedValue(answer(500, 'Internal error'));
    expect(await fetchLessonFile('os-a')).toEqual({
      kind: 'broken',
      problem: 'the preview server answered 500',
    });
  });

  test('is broken when the answer is not JSON', async () => {
    fetchMock.mockResolvedValue(answer(200, '{ "id": '));
    expect(await fetchLessonFile('os-a')).toEqual({
      kind: 'broken',
      problem: expect.stringMatching(/^cannot read JSON \(.+\)$/),
    });
  });

  test('cannot be reached when the request fails, with the address it tried', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    expect(await fetchLessonFile('os-a')).toEqual({
      kind: 'unreachable',
      address: 'http://192.168.1.5:8090',
      reason: 'Network request failed',
    });
  });

  test('cannot be reached when no answer comes in time', async () => {
    jest.useFakeTimers();
    fetchMock.mockImplementation(
      (_url: string, init: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          init.signal.addEventListener('abort', () => reject(new Error('Aborted')));
        }),
    );

    const pending = fetchLessonFile('os-a');
    jest.advanceTimersByTime(PREVIEW_TIMEOUT);
    expect(await pending).toEqual({
      kind: 'unreachable',
      address: 'http://192.168.1.5:8090',
      reason: 'no answer within 5 seconds',
    });
  });

  test('is not asked for when the address is unknown', async () => {
    mockConstants.expoConfig = null;
    expect(await fetchLessonFile('os-a')).toEqual({
      kind: 'unreachable',
      address: undefined,
      reason: 'the address of this computer is not known',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('the list of lessons from the preview server', () => {
  test('lists each lesson file, and the files the app cannot open', async () => {
    const list = {
      lessons: [{ id: 'os-a', title: 'Lesson A', course: 'os', status: 'draft', path: 'os/os-a.json' }],
      problems: ['os/broken.json: cannot read JSON (oops)'],
    };
    fetchMock.mockResolvedValue(answer(200, JSON.stringify(list)));

    expect(await fetchLessonList()).toEqual({ kind: 'list', list });
    expect(fetchMock).toHaveBeenCalledWith(
      'http://192.168.1.5:8090/lessons',
      expect.objectContaining({ cache: 'no-store' }),
    );
  });

  test('is broken when the answer is not a list this app can read', async () => {
    fetchMock.mockResolvedValue(answer(200, '{"lessons":[{"title":"No id"}],"problems":[]}'));
    expect(await fetchLessonList()).toEqual({
      kind: 'broken',
      problem: 'the list from the preview server cannot be read',
    });

    fetchMock.mockResolvedValue(answer(500, '{"error":"cannot read the lesson files (gone)"}'));
    expect(await fetchLessonList()).toEqual({
      kind: 'broken',
      problem: 'cannot read the lesson files (gone)',
    });
  });

  test('cannot be reached when the request fails', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));
    expect(await fetchLessonList()).toEqual({
      kind: 'unreachable',
      address: 'http://192.168.1.5:8090',
      reason: 'Network request failed',
    });
  });
});
