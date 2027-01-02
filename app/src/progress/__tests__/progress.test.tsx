import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';

import {
  completeLesson,
  getProgress,
  loadProgress,
  PROGRESS_KEY,
  setBookmark,
  useProgress,
} from '../progress';

const inStorage = async () => JSON.parse((await AsyncStorage.getItem(PROGRESS_KEY)) ?? 'null');
const store = (value: unknown) => AsyncStorage.setItem(PROGRESS_KEY, JSON.stringify(value));
/** Loading waits for every save before it, so this also settles those. */
const settle = loadProgress;
/** Lets everything that does not wait for the test run. */
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Holds the next write to storage until the returned function is called. */
function holdNextWrite() {
  const setItem = jest.mocked(AsyncStorage.setItem);
  const write = setItem.getMockImplementation()!;
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  setItem.mockImplementationOnce(async (key, value) => {
    await held;
    await write(key, value);
  });
  return release;
}

beforeEach(async () => {
  await settle();
  await AsyncStorage.clear();
  await loadProgress();
});

test('starts with nothing done and nothing bookmarked', () => {
  expect(getProgress()).toEqual({ completed: [], bookmarks: [] });
});

test('a finished lesson and a bookmark show at once and are saved', async () => {
  function Probe() {
    const { completed, bookmarks } = useProgress();
    return <Text testID="probe">{`${completed.join()} / ${bookmarks.join()}`}</Text>;
  }
  await render(<Probe />);
  await act(async () => {
    completeLesson('os-fifo');
    setBookmark('os-lru', true);
    expect(getProgress()).toEqual({ completed: ['os-fifo'], bookmarks: ['os-lru'] });
    await settle();
  });
  expect(screen.getByTestId('probe')).toHaveTextContent('os-fifo / os-lru');
  expect(await inStorage()).toEqual({ completed: ['os-fifo'], bookmarks: ['os-lru'] });
});

test('at start the saved progress is read', async () => {
  await store({ completed: ['a'], bookmarks: ['b', 'c'] });
  await loadProgress();
  expect(getProgress()).toEqual({ completed: ['a'], bookmarks: ['b', 'c'] });
});

test('a bookmark can be taken off again', async () => {
  setBookmark('a', true);
  setBookmark('b', true);
  setBookmark('a', false);
  await settle();
  expect((await inStorage()).bookmarks).toEqual(['b']);
});

test('finishing a lesson again changes and saves nothing', async () => {
  completeLesson('a');
  await settle();
  const before = getProgress();
  jest.mocked(AsyncStorage.setItem).mockClear();
  completeLesson('a');
  await settle();
  expect(getProgress().completed).toEqual(before.completed);
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
});

test.each([
  ['text that is not JSON', 'not json'],
  ['null', 'null'],
  ['a list', '["a"]'],
  ['lists of something else', '{"completed":5,"bookmarks":[1,null]}'],
])('saved as %s, it reads as nothing', async (_name, text) => {
  await AsyncStorage.setItem(PROGRESS_KEY, text);
  await loadProgress();
  expect(getProgress()).toEqual({ completed: [], bookmarks: [] });
});

test('keeps what another browser tab saved in the meantime', async () => {
  completeLesson('mine');
  await settle();
  await store({ completed: ['mine', 'theirs'], bookmarks: ['kept'] });
  setBookmark('new', true);
  await settle();
  expect(await inStorage()).toEqual({ completed: ['mine', 'theirs'], bookmarks: ['kept', 'new'] });
  expect(getProgress()).toEqual(await inStorage());
});

test('storage that cannot be read at start is never overwritten', async () => {
  await store({ completed: ['a', 'b'], bookmarks: [] });
  // At start, and again at the first save.
  jest
    .mocked(AsyncStorage.getItem)
    .mockRejectedValueOnce(new Error('storage is broken'))
    .mockRejectedValueOnce(new Error('storage is broken'));
  await expect(loadProgress()).resolves.toBeUndefined();
  completeLesson('c');
  await settle();
  // The screens show it, though it is not saved yet.
  expect(getProgress().completed).toContain('c');
  expect((await inStorage()).completed).toEqual(['a', 'b']);

  completeLesson('d');
  await settle();
  expect((await inStorage()).completed).toEqual(['a', 'b', 'c', 'd']);
});

test('a change made while a save is under way is saved too', async () => {
  const release = holdNextWrite();
  completeLesson('a');
  await flush();
  completeLesson('b');
  release();
  await settle();
  expect((await inStorage()).completed).toEqual(['a', 'b']);
  expect(getProgress().completed).toEqual(['a', 'b']);
});

test('two saves never run at the same time', async () => {
  jest.mocked(AsyncStorage.setItem).mockClear();
  const release = holdNextWrite();
  completeLesson('a');
  await flush();
  completeLesson('b');
  await flush();
  expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
  release();
  await settle();
});

test('an id saved twice reads as one', async () => {
  await store({ completed: ['a', 'a'], bookmarks: ['b', 'b'] });
  await loadProgress();
  expect(getProgress()).toEqual({ completed: ['a'], bookmarks: ['b'] });
});

test('a save leaves what the screens show as it is', async () => {
  completeLesson('a');
  const shown = getProgress();
  await settle();
  expect(getProgress()).toBe(shown);
});

test('a change that failed to save is saved when it is made again', async () => {
  jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('disk full'));
  completeLesson('a');
  await settle();
  expect(await inStorage()).toBeNull();

  completeLesson('a');
  await settle();
  expect(await inStorage()).toEqual({ completed: ['a'], bookmarks: [] });
});

test('a save that fails is tried again with the next change', async () => {
  jest.mocked(AsyncStorage.setItem).mockRejectedValueOnce(new Error('disk full'));
  setBookmark('a', true);
  await settle();
  expect(getProgress().bookmarks).toEqual(['a']);
  expect(await inStorage()).toBeNull();

  completeLesson('b');
  await settle();
  expect(await inStorage()).toEqual({ completed: ['b'], bookmarks: ['a'] });
});
