import { useEffect, useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';
import {
  ReduceMotion,
  useReducedMotion,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';

/** How long a block takes to move from one step's state to the next (plan, section 10). */
export const MOVE_DURATION = 350;

/*
 * The reduce-motion setting, kept once for all blocks. There must be only one listener: on the
 * web, react-native-web files listeners under the handler's source text, so blocks that each
 * added their own would remove one another's.
 */
/** The latest value AccessibilityInfo gave, or undefined before it has given one. */
let latest: boolean | undefined;
/** Counts the questions asked and changes heard, so that an out-of-date answer is dropped. */
let newest = 0;
const blocksListening = new Set<() => void>();
let subscription: { remove: () => void } | undefined;

function publish(reduceMotion: boolean) {
  latest = reduceMotion;
  blocksListening.forEach((notify) => notify());
}

/** Starts listening with the first block and stops with the last one. */
function subscribe(notify: () => void) {
  blocksListening.add(notify);
  if (blocksListening.size === 1) {
    subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      newest += 1;
      publish(enabled);
    });
    const question = ++newest;
    AccessibilityInfo.isReduceMotionEnabled().then(
      (enabled) => {
        if (question === newest) publish(enabled);
      },
      // No answer: keep the value there already is.
      () => {},
    );
  }

  return () => {
    blocksListening.delete(notify);
    if (blocksListening.size === 0) {
      // Only a guard: react-native-web returns nothing from addEventListener in a browser
      // without matchMedia, but Reanimated needs matchMedia on the web anyway.
      subscription?.remove();
      subscription = undefined;
    }
  };
}

/**
 * Whether the phone, or the browser, asks for less motion (plan, section 17). It starts from
 * the last value heard from AccessibilityInfo or, before any answer at all, from the value
 * Reanimated read when the app started. While a block is on screen it follows changes to the
 * setting; with no block on screen nothing listens, and the first block to appear asks again.
 */
export function useReduceMotion(): boolean {
  const atStart = useReducedMotion();
  const read = () => latest ?? atStart;
  return useSyncExternalStore(subscribe, read, read);
}

/**
 * A number that eases to `target` whenever the target changes (plan, section 10), or jumps
 * there when `reduceMotion` is true (plan, section 17). Blocks only animate between states
 * worked out from the lesson; the animation itself is never the source of truth.
 *
 * `from` is where it starts when the block first draws it, such as 0 for a bar that grows into
 * place; it moves to `target` straight away, or jumps there with reduce motion on.
 */
export function useMovingValue(
  target: number,
  reduceMotion: boolean,
  from: number = target,
): SharedValue<number> {
  const value = useSharedValue(reduceMotion ? target : from);
  useEffect(() => {
    value.set(
      reduceMotion
        ? target
        : // Never: Reanimated only knows the setting from app start, so it must not overrule
          // the live one passed in here.
          withTiming(target, { duration: MOVE_DURATION, reduceMotion: ReduceMotion.Never }),
    );
  }, [target, reduceMotion, value]);
  return value;
}
