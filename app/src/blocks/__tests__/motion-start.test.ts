// A file of its own, so that the stored reduce-motion setting has never had an answer.
import { renderHook } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { useReduceMotion } from '../motion';

// The setting as Reanimated read it when the app started: less motion.
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('react-native-reanimated'),
  useReducedMotion: () => true,
}));

test('starts from the value read at app start until AccessibilityInfo answers', async () => {
  // A question that is never answered.
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockReturnValue(new Promise(() => {}));
  const { result } = await renderHook(() => useReduceMotion());
  expect(result.current).toBe(true);
});
