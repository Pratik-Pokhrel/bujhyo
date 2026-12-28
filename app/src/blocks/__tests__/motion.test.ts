import { act, cleanup, renderHook } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { MOVE_DURATION, useMovingValue, useReduceMotion } from '../motion';

// React Native's Jest setup replaces AccessibilityInfo with mocks: reduce motion is off.
const isReduceMotionEnabled = jest.mocked(AccessibilityInfo.isReduceMotionEnabled);
const addEventListener = jest.mocked(AccessibilityInfo.addEventListener);

/** One frame at 60 frames a second, in milliseconds. */
const FRAME = 16;

afterEach(() => {
  jest.useRealTimers();
  isReduceMotionEnabled.mockReset().mockResolvedValue(false);
  addEventListener.mockClear();
});

// The setting is stored once for all blocks. Take every hook down, then let one ask the mock
// (reduce motion off) again, so no test starts with the value another one left behind.
beforeEach(async () => {
  await cleanup();
  await (await renderHook(() => useReduceMotion())).unmount();
  isReduceMotionEnabled.mockClear();
  addEventListener.mockClear();
});

/** The handler the hook gave to AccessibilityInfo, as the phone would call it. */
const changeHandler = () => {
  const [event, handler] = addEventListener.mock.calls[0] as unknown as [
    string,
    (enabled: boolean) => void,
  ];
  expect(event).toBe('reduceMotionChanged');
  return handler;
};

const renderMovingValue = (target: number, reduceMotion = false) =>
  renderHook(({ to }: { to: number }) => useMovingValue(to, reduceMotion), {
    initialProps: { to: target },
  });

describe('useMovingValue', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  test('starts at its target without moving', async () => {
    const { result } = await renderMovingValue(52);
    expect(result.current.get()).toBe(52);
  });

  test('eases to a new target over the move duration', async () => {
    const { result, rerender } = await renderMovingValue(0);
    await rerender({ to: 100 });

    jest.advanceTimersByTime(MOVE_DURATION - FRAME);
    expect(result.current.get()).toBeGreaterThan(0);
    expect(result.current.get()).toBeLessThan(100);

    jest.advanceTimersByTime(2 * FRAME);
    expect(result.current.get()).toBe(100);
  });

  test('jumps straight to a new target when reduce motion is on', async () => {
    const { result, rerender } = await renderMovingValue(0, true);
    await rerender({ to: 100 });
    expect(result.current.get()).toBe(100);
  });

  test('moves from a start value to its target when it first appears', async () => {
    const { result } = await renderHook(() => useMovingValue(100, false, 0));
    jest.advanceTimersByTime(MOVE_DURATION - FRAME);
    expect(result.current.get()).toBeGreaterThan(0);
    expect(result.current.get()).toBeLessThan(100);
    jest.advanceTimersByTime(2 * FRAME);
    expect(result.current.get()).toBe(100);
  });

  test('starts at its target, not the start value, when reduce motion is on', async () => {
    const { result } = await renderHook(() => useMovingValue(100, true, 0));
    expect(result.current.get()).toBe(100);
  });
});

describe('useReduceMotion', () => {
  test('is off when the phone does not ask for less motion', async () => {
    const { result } = await renderHook(() => useReduceMotion());
    expect(isReduceMotionEnabled).toHaveBeenCalled();
    expect(result.current).toBe(false);
  });

  test('is on when the phone asks for less motion', async () => {
    isReduceMotionEnabled.mockResolvedValue(true);
    const { result } = await renderHook(() => useReduceMotion());
    expect(result.current).toBe(true);
  });

  test('follows the setting when it changes', async () => {
    const { result } = await renderHook(() => useReduceMotion());
    const handler = changeHandler();

    await act(async () => handler(true));
    expect(result.current).toBe(true);
    await act(async () => handler(false));
    expect(result.current).toBe(false);
  });

  test('keeps a change that arrives before the answer to the first question', async () => {
    let answer: (enabled: boolean) => void = () => {};
    isReduceMotionEnabled.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const { result } = await renderHook(() => useReduceMotion());

    await act(async () => changeHandler()(true));
    await act(async () => answer(false));
    expect(result.current).toBe(true);
  });

  test('keeps the value already known when the question fails', async () => {
    isReduceMotionEnabled.mockRejectedValue(new Error('no answer'));
    const { result } = await renderHook(() => useReduceMotion());
    expect(result.current).toBe(false);
  });

  test('listens once however many blocks are on screen', async () => {
    const first = await renderHook(() => useReduceMotion());
    const second = await renderHook(() => useReduceMotion());
    expect(addEventListener).toHaveBeenCalledTimes(1);
    const subscription = addEventListener.mock.results[0].value as { remove: jest.Mock };
    const handler = changeHandler();

    await first.unmount();
    expect(subscription.remove).not.toHaveBeenCalled();
    await act(async () => handler(true));
    expect(second.result.current).toBe(true);

    await second.unmount();
    expect(subscription.remove).toHaveBeenCalledTimes(1);
  });

  test('does not fail when AccessibilityInfo gives nothing to remove', async () => {
    addEventListener.mockReturnValueOnce(undefined as never);
    const { result, unmount } = await renderHook(() => useReduceMotion());
    expect(result.current).toBe(false);
    await expect(unmount()).resolves.toBeUndefined();
  });

  test('stops listening when the block goes away', async () => {
    const { unmount } = await renderHook(() => useReduceMotion());
    const subscription = addEventListener.mock.results[0].value as { remove: jest.Mock };
    expect(subscription.remove).not.toHaveBeenCalled();

    await unmount();
    expect(subscription.remove).toHaveBeenCalled();
  });
});
