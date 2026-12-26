import { fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, processColor, useColorScheme } from 'react-native';

import { colors } from '@/theme/colors';

import { describeMemoryGrid, MemoryGrid, readMemoryGrid } from '../MemoryGrid';
import * as motion from '../motion';

// React Native's Jest setup replaces useColorScheme with a mock that answers 'light'.
const colorScheme = jest.mocked(useColorScheme);

const frames = { label: 'Memory (3 frames)', slots: 3, cells: [7, null, null], flash: [0] };

/** Renders the grid and gives it a width, as the phone does after its first layout. */
async function renderGrid(state: Record<string, unknown>) {
  await render(<MemoryGrid state={state} />);
  await fireEvent.layout(screen.getByRole('image'), { width: 320 });
}

afterEach(() => {
  colorScheme.mockReturnValue('light');
  jest.restoreAllMocks();
});

describe('readMemoryGrid', () => {
  test('fills the slots that have no cell yet with empty ones', () => {
    expect(readMemoryGrid({ slots: 3, cells: [7] })).toEqual({
      label: undefined,
      values: [7, null, null],
      flash: new Set(),
    });
    expect(readMemoryGrid({ slots: 3 }).values).toEqual([null, null, null]);
  });

  test('counts the cells when the number of slots is missing or unusable', () => {
    for (const slots of [undefined, 0, -2, 2.5, '3']) {
      expect(readMemoryGrid({ slots, cells: [7, 0] }).values).toEqual([7, 0]);
    }
  });

  test('shows no more cells than there are slots', () => {
    expect(readMemoryGrid({ slots: 2, cells: [7, 0, 1] }).values).toEqual([7, 0]);
  });

  test('ignores a flash that does not point at a slot', () => {
    expect(readMemoryGrid({ slots: 3, flash: [2, 3, -1, 1.5, '0', 2] }).flash).toEqual(new Set([2]));
  });
});

describe('readMemoryGrid with too much to draw', () => {
  test('reads no more than 32 slots, and drops a flash beyond them', () => {
    const grid = readMemoryGrid({ slots: 100, flash: [31, 40] });
    expect(grid.values).toHaveLength(32);
    expect(grid.flash).toEqual(new Set([31]));
    expect(readMemoryGrid({ cells: Array(40).fill(1) }).values).toHaveLength(32);
  });
});

describe('describeMemoryGrid', () => {
  test('says the label, every slot and which slot just changed', () => {
    expect(describeMemoryGrid(frames)).toBe(
      'Memory (3 frames): 7, empty, empty. Just changed: slot 1.',
    );
  });

  test('lists several changed slots in order', () => {
    expect(describeMemoryGrid({ cells: [2, 0], flash: [1, 0] })).toBe(
      'Slots: 2, 0. Just changed: slots 1 and 2.',
    );
    expect(describeMemoryGrid({ cells: [1, 2, 3], flash: [2, 1, 0] })).toBe(
      'Slots: 1, 2, 3. Just changed: slots 1, 2 and 3.',
    );
  });

  test('says "none" when there are no slots', () => {
    expect(describeMemoryGrid({})).toBe('Slots: none.');
  });
});

describe('MemoryGrid', () => {
  test('is one image to a screen reader, described in one line', async () => {
    await renderGrid(frames);
    expect(
      screen.getByRole('image', { name: 'Memory (3 frames): 7, empty, empty. Just changed: slot 1.' }),
    ).toBeOnTheScreen();
  });

  test('draws one slot per frame once it knows its width', async () => {
    await render(<MemoryGrid state={frames} />);
    expect(screen.queryByTestId('memory-slot-0')).toBeNull();

    await fireEvent.layout(screen.getByRole('image'), { width: 320 });
    expect(screen.getAllByTestId(/^memory-slot-/)).toHaveLength(3);
  });

  test('marks a changed slot with a thick outline as well as colour', async () => {
    await renderGrid(frames);
    expect(screen.getByTestId('memory-slot-0')).toHaveProp('strokeWidth', 3);
    expect(screen.getByTestId('memory-slot-1')).toHaveProp('strokeWidth', 1.5);
  });

  test('highlights only the changed slot', async () => {
    await renderGrid(frames);
    expect(screen.getByTestId('memory-glow-0')).toHaveProp('fillOpacity', 1);
    expect(screen.getByTestId('memory-glow-1')).toHaveProp('fillOpacity', 0);
  });

  test('moves the highlight to the newly changed slot', async () => {
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderGrid(frames);
    moving.mockClear();

    await screen.rerender(<MemoryGrid state={{ ...frames, cells: [7, 0, null], flash: [1] }} />);
    // One call per slot, in slot order.
    expect(moving.mock.calls.slice(-3)).toEqual([
      [0, false],
      [1, false],
      [0, false],
    ]);
  });

  test('tells the highlight not to fade when the phone asks for less motion', async () => {
    jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValueOnce(true);
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderGrid(frames);
    moving.mockClear();

    await screen.rerender(<MemoryGrid state={{ ...frames, cells: [7, 0, null], flash: [1] }} />);
    expect(moving.mock.calls.slice(-3)).toEqual([
      [0, true],
      [1, true],
      [0, true],
    ]);
  });

  test('shows the highlight at once when told to show the state at once', async () => {
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderGrid(frames);
    moving.mockClear();

    await screen.rerender(
      <MemoryGrid state={{ ...frames, cells: [7, 0, null], flash: [1] }} instant />,
    );
    expect(moving.mock.calls.slice(-3)).toEqual([
      [0, true],
      [1, true],
      [0, true],
    ]);
  });

  test('uses the dark colours when the phone is in dark mode', async () => {
    colorScheme.mockReturnValue('dark');
    await renderGrid(frames);
    expect(screen.getByTestId('memory-cell-1')).toHaveProp('fill', {
      type: 0,
      payload: processColor(colors.dark.cell),
    });
    expect(screen.getByTestId('memory-glow-0')).toHaveProp('fill', {
      type: 0,
      payload: processColor(colors.dark.accentFill),
    });
  });
});
