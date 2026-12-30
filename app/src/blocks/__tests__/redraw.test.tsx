import { fireEvent, render, screen } from '@testing-library/react-native';

import { Table } from '../Table';
import { Timeline } from '../Timeline';

// Counts the shapes and texts drawn again: each one sets up its animation with useAnimatedProps.
// Setting one up again on a phone is slow, so a step must only redraw what it changes.
let mockSetUps = 0;
jest.mock('react-native-reanimated', () => {
  const real = jest.requireActual('react-native-reanimated');
  return {
    ...real,
    useAnimatedProps: (...args: unknown[]) => {
      mockSetUps += 1;
      return real.useAnimatedProps(...args);
    },
  };
});

/** Draws a block at a width, then counts the set-ups when it is drawn with `next`. */
async function setUpsFor(
  Block: typeof Table,
  state: Record<string, unknown>,
  next: Record<string, unknown>,
) {
  const { rerender } = await render(<Block state={state} />);
  await fireEvent.layout(screen.getByRole('image'), { width: 320 });
  mockSetUps = 0;
  await rerender(<Block state={next} />);
  return mockSetUps;
}

const processes = {
  label: 'Processes',
  cols: ['Process', 'Arrival', 'Burst', 'Finish'],
  rows: [
    ['P1', 0, 5, 9],
    ['P2', 1, 3, 7],
    ['P3', 3, 2, null],
  ],
};

const timeline = {
  label: 'CPU over time',
  axis: [0, 10],
  lanes: ['CPU'],
  bars: [
    { lane: 'CPU', start: 0, end: 2, text: 'P1' },
    { lane: 'CPU', start: 2, end: 4, text: 'P2' },
    { lane: 'CPU', start: 4, end: 6, text: 'P1' },
  ],
};

describe('a step redraws only what it changes', () => {
  test('Table: one changed value redraws only its text', async () => {
    const next = structuredClone(processes);
    next.rows[1][3] = 8;
    expect(await setUpsFor(Table, processes, next)).toBe(1);
  });

  test('Table: the same table, as new objects, redraws nothing', async () => {
    expect(await setUpsFor(Table, processes, structuredClone(processes))).toBe(0);
  });

  test('Timeline: a new bar draws only itself, and the bars before it are not drawn again', async () => {
    const next = structuredClone(timeline);
    next.bars.push({ lane: 'CPU', start: 6, end: 8, text: 'P3' });
    const unchanged = await setUpsFor(Timeline, timeline, structuredClone(timeline));
    // A bar is two shapes and one line of text.
    expect(await setUpsFor(Timeline, timeline, next)).toBe(unchanged + 3);
    // Only the lane, whose drawing is cheap, is drawn again: never the three bars (nine).
    expect(unchanged).toBeLessThan(9);
  });
});
