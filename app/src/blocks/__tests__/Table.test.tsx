import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Dimensions, processColor, useColorScheme } from 'react-native';

import { colors } from '@/theme/colors';

import * as motion from '../motion';
import { MOVE_DURATION } from '../motion';
import { describeTable, Table } from '../Table';
import { layoutTable, readTable } from '../tableLayout';
import { LINE_HEIGHT } from '../timelineLayout';

// React Native's Jest setup replaces useColorScheme with a mock that answers 'light'.
const colorScheme = jest.mocked(useColorScheme);

const processes = {
  label: 'Processes',
  cols: ['Process', 'Burst', 'Finish'],
  rows: [
    ['P1', 6, 6],
    ['P2', 3, null],
  ],
  flash: [[0, 2]],
};

/** The words an SVG text draws: react-native-svg keeps them in its children's `content`. */
function textOf(testID: string): string {
  const words: string[] = [];
  const walk = (node: unknown) => {
    if (typeof node === 'string') words.push(node);
    else if (node && typeof node === 'object') {
      const { props, children } = node as { props?: Record<string, unknown>; children?: unknown[] };
      if (typeof props?.content === 'string') words.push(props.content);
      for (const child of children ?? []) walk(child);
    }
  };
  walk(screen.getByTestId(testID));
  return words.join('');
}

/** Renders the table and gives it a width, as the phone does after its first layout. */
async function renderTable(state: Record<string, unknown>, instant = false) {
  await render(<Table state={state} instant={instant} />);
  await fireEvent.layout(screen.getByRole('image'), { width: 320 });
}

afterEach(() => {
  colorScheme.mockReturnValue('light');
  jest.restoreAllMocks();
});

describe('Table', () => {
  test('is one image to a screen reader, described in one line', async () => {
    await renderTable(processes);
    expect(screen.getByRole('image', { name: describeTable(processes) })).toBeOnTheScreen();
  });

  test('draws its header and cells once it knows its width', async () => {
    await render(<Table state={processes} />);
    expect(screen.queryByTestId('table-cell-0-0')).toBeNull();

    await fireEvent.layout(screen.getByRole('image'), { width: 320 });
    expect(screen.getAllByTestId(/^table-header-\d+$/)).toHaveLength(3);
    expect(screen.getAllByTestId(/^table-cell-\d+-\d+$/)).toHaveLength(6);
    expect(textOf('table-text-0-0')).toBe('P1');
    // An empty cell draws no text element.
    expect(screen.queryByTestId('table-text-1-2')).toBeNull();
  });

  test('marks a changed cell with a fill and a thick outline, not colour alone', async () => {
    await renderTable(processes);
    expect(screen.getByTestId('table-glow-0-2')).toBeOnTheScreen();
    expect(screen.getByTestId('table-outline-0-2')).toHaveProp('strokeWidth', 3);
    expect(screen.queryByTestId('table-glow-0-1')).toBeNull();
    expect(screen.queryByTestId('table-outline-0-1')).toBeNull();
  });

  test('outlines a looked-at cell and a looked-at row without filling them', async () => {
    await renderTable({ ...processes, flash: [], hl: [[1, 1]], hlRows: [0] });
    expect(screen.getByTestId('table-outline-1-1')).toHaveProp('strokeWidth', 3);
    expect(screen.getByTestId('table-row-outline-0')).toHaveProp('strokeWidth', 3);
    expect(screen.queryByTestId('table-glow-1-1')).toBeNull();
  });

  test('writes out tags and column marks', async () => {
    await renderTable({
      ...processes,
      cellTag: { '0,2': 'new' },
      rowTag: { 1: 'in use' },
      colMark: { 1: 'tested' },
    });
    expect(textOf('table-tag-0-2')).toBe('new');
    expect(textOf('table-tag-1-0')).toBe('in use');
    expect(textOf('table-mark-1')).toBe('tested');
  });

  test('draws the footnote as text under the table', async () => {
    await renderTable({ ...processes, footnote: 'Ties go to the lower number.' });
    expect(screen.getByText('Ties go to the lower number.')).toBeOnTheScreen();
  });

  test('fills a cell changed on the first draw in place', async () => {
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderTable(processes);
    // Where the fill starts is read when it is first drawn.
    // The fill is the only moving value that heads for 1.
    expect(moving.mock.calls.find((call) => call[0] === 1)).toEqual([1, false, 1]);
  });

  test('fades a cell that changes at a later step in from nothing', async () => {
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderTable({ ...processes, flash: [] });
    await screen.rerender(<Table state={processes} />);
    expect(moving.mock.calls.at(-1)).toEqual([1, false, 0]);
  });

  test('shows a changed cell at once when the phone asks for less motion', async () => {
    jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValueOnce(true);
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderTable({ ...processes, flash: [] });
    await screen.rerender(<Table state={processes} />);
    expect(moving.mock.calls.at(-1)).toEqual([1, true, 0]);
  });

  test('shows a changed cell at once when told to show the state at once', async () => {
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderTable({ ...processes, flash: [] }, true);
    await screen.rerender(<Table state={processes} instant />);
    expect(moving.mock.calls.at(-1)).toEqual([1, true, 0]);
  });

  test('draws one outline for a cell that is both changed and looked at', async () => {
    const error = jest.spyOn(console, 'error');
    await renderTable({ ...processes, hl: [[0, 2]] });
    expect(screen.getAllByTestId('table-outline-0-2')).toHaveLength(1);
    expect(error).not.toHaveBeenCalled();
  });

  test('uses the dark colours when the phone is in dark mode', async () => {
    colorScheme.mockReturnValue('dark');
    await renderTable(processes);
    expect(screen.getByTestId('table-cell-1-1')).toHaveProp('fill', {
      type: 0,
      payload: processColor(colors.dark.cell),
    });
    expect(screen.getByTestId('table-glow-0-2')).toHaveProp('fill', {
      type: 0,
      payload: processColor(colors.dark.accentFill),
    });
  });

  const semaphore = {
    cols: ['Name', 'Value'],
    rows: [['Producer', 'ready'], ['Consumer', 'ready']],
  };
  const blocked = {
    cols: semaphore.cols,
    rows: [['Producer', 'ready'], ['Consumer', 'blocked on empty']],
    flash: [[1, 1]],
    hlRows: [0],
  };
  const layoutOf = (state: Record<string, unknown>) =>
    layoutTable(readTable(state), 320, Dimensions.get('window').fontScale);
  const xOf = (testID: string): number => {
    const { x } = screen.getByTestId(testID).props;
    return Array.isArray(x) ? x[0] : x;
  };

  test('slides the columns when a value gets longer, and does not jump', async () => {
    const [before, after] = [layoutOf(semaphore), layoutOf(blocked)];
    expect(after.headers[1].x).toBeLessThan(before.headers[1].x - 30);
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderTable(semaphore);
    moving.mockClear();

    await screen.rerender(<Table state={blocked} />);
    // The new column edge and width go through moving values, with motion on.
    const calls = moving.mock.calls.map((call) => [call[0], call[1]]);
    expect(calls).toContainEqual([after.headers[1].x, false]);
    expect(calls).toContainEqual([after.headers[1].width, false]);
    // Everything in the column is still drawn where the value is, so nothing has jumped, also
    // the fill and outline that appear at this step.
    for (const testID of ['table-header-1', 'table-cell-0-1', 'table-glow-1-1']) {
      expect(xOf(testID)).toBe(before.headers[1].x);
    }
    expect(xOf('table-outline-1-1')).toBe(before.headers[1].x + 1.5);
    const middle = before.headers[1].x + before.headers[1].width / 2;
    expect(xOf('table-header-text-1')).toBe(middle);
    expect(xOf('table-text-1-1')).toBe(middle);
    expect(screen.getByTestId('table-row-outline-0').props.width).toBe(320 - 2 * 2 - 3);
  });

  test('slides rows when their height changes', async () => {
    const cols = ['A', 'B', 'C', 'D', 'E', 'F'];
    const small = { cols, rows: [['x', 'x', 'x', 'x', 'x', 'x'], ['x', 'x', 'x', 'x', 'x', 'x']] };
    const long = { cols, rows: [Array(6).fill('waited'), Array(6).fill('waited')] };
    const [before, after] = [layoutOf(small), layoutOf(long)];
    expect(after.rowHeight).not.toBe(before.rowHeight);
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderTable(small);
    moving.mockClear();

    await screen.rerender(<Table state={long} />);
    expect(moving.mock.calls.map((call) => [call[0], call[1]])).toContainEqual([after.rowHeight, false]);
    expect(screen.getByTestId('table-cell-1-0').props.y).toBe(before.cells[6].y);
  });

  // Two cells only: every frame of the fake clock redraws every moving shape, which is slow.
  const tall = { cols: ['A', 'B'], rows: [['x', 'x']] };
  // Text this long only fits at a small font, so the row gets lower.
  const low = { cols: tall.cols, rows: [['x'.repeat(23), 'x'.repeat(23)]] };
  const drawingHeight = () => Number(screen.getByTestId('table-drawing').props.height);
  const wait = (time: number) => act(async () => void jest.advanceTimersByTime(time));

  test('keeps its height while the rows shrink, then takes the new one', async () => {
    jest.useFakeTimers();
    try {
      const [from, to] = [layoutOf(tall).height, layoutOf(low).height];
      expect(to).toBeLessThan(from);
      await renderTable(tall);
      expect(drawingHeight()).toBe(from);

      await screen.rerender(<Table state={low} />);
      await wait(MOVE_DURATION - 1);
      expect(drawingHeight()).toBe(from);
      await wait(1);
      expect(drawingHeight()).toBe(to);

      // A taller table gets its room at once, and holds it through a second change mid-move.
      await screen.rerender(<Table state={tall} />);
      expect(drawingHeight()).toBe(from);
      await wait(MOVE_DURATION / 2);
      await screen.rerender(<Table state={low} />);
      await wait(MOVE_DURATION - 1);
      expect(drawingHeight()).toBe(from);
      await wait(1);
      expect(drawingHeight()).toBe(to);
    } finally {
      jest.useRealTimers();
    }
    // A time limit well over what it takes, for a slow or busy computer.
  }, 20000);

  test('starts the wait again at each change, however many come', async () => {
    jest.useFakeTimers();
    try {
      const [from, to] = [layoutOf(tall).height, layoutOf(low).height];
      await renderTable(tall);
      await screen.rerender(<Table state={low} />);
      await wait(100);
      await screen.rerender(<Table state={tall} />);
      await wait(100);
      await screen.rerender(<Table state={low} />);
      // At the end of the first change's wait, the last move is still going.
      await wait(MOVE_DURATION - 200);
      expect(drawingHeight()).toBe(from);
      await wait(200 - 1);
      expect(drawingHeight()).toBe(from);
      await wait(1);
      expect(drawingHeight()).toBe(to);
    } finally {
      jest.useRealTimers();
    }
  }, 20000);

  test.each([
    ['the phone asks for less motion', true, false],
    ['it is told to show the state at once', false, true],
  ])('takes a lower height at once when %s', async (_name, lessMotion, instant) => {
    if (lessMotion) jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValueOnce(true);
    await renderTable(tall, instant);
    await screen.rerender(<Table state={low} instant={instant} />);
    expect(drawingHeight()).toBe(layoutOf(low).height);
  });

  test('draws only the tag in an empty cell that has one', async () => {
    await renderTable({ ...processes, flash: [], hl: [[1, 2]], cellTag: { '1,2': 'next' } });
    expect(screen.queryByTestId('table-text-1-2')).toBeNull();
    expect(textOf('table-tag-1-2')).toBe('next');
  });

  test('slides the header texts and marks up or down with the header', async () => {
    const pages = (value: string) => ({
      cols: ['Page', 'Frame', 'Valid', 'State'],
      rows: [['0', 1, 'y', value]],
      colMark: { 1: 'key' },
    });
    const [ok, swapped] = [pages('ok'), pages('swapped out to disk')];
    const scale = Dimensions.get('window').fontScale;
    const [before, after] = [ok, swapped].map((state) => layoutTable(readTable(state), 288, scale));
    expect(after.headerBaseline).not.toBe(before.headerBaseline);
    expect(after.markTop).not.toBe(before.markTop);
    const moving = jest.spyOn(motion, 'useMovingValue');
    await render(<Table state={ok} />);
    await fireEvent.layout(screen.getByRole('image'), { width: 288 });
    const yOf = (testID: string): number => [screen.getByTestId(testID).props.y].flat()[0];
    expect(yOf('table-header-text-0')).toBe(before.headers[0].text.y);
    expect(yOf('table-mark-1')).toBe(before.headers[1].mark!.y);
    moving.mockClear();

    await screen.rerender(<Table state={swapped} />);
    const calls = moving.mock.calls.map((call) => [call[0], call[1]]);
    expect(calls).toContainEqual([after.headerBaseline, false]);
    expect(calls).toContainEqual([after.markTop, false]);
    // Still where the header box is, so neither has jumped. The mark is the same size here before
    // and after.
    expect(yOf('table-header-text-0')).toBe(before.headers[0].text.y);
    expect(yOf('table-mark-1')).toBe(before.markTop + after.headers[1].mark!.fontSize);
  });

  test('draws both lines of a two-line header, and the mark, where the layout says', async () => {
    const state = {
      cols: ['Page', 'Frame', 'Valid bit', 'Referenced'],
      rows: [['0', 1, 'y', 'n']],
      colMark: { 2: 'key' },
    };
    const layout = layoutTable(readTable(state), 288, Dimensions.get('window').fontScale);
    const { text, mark } = layout.headers[2];
    expect(text.lines).toEqual(['Valid', 'bit']);
    await render(<Table state={state} />);
    await fireEvent.layout(screen.getByRole('image'), { width: 288 });
    const yOf = (testID: string): number => [screen.getByTestId(testID).props.y].flat()[0];
    expect(textOf('table-header-text-2')).toBe('Valid');
    expect(textOf('table-header-text-2-line2')).toBe('bit');
    expect(yOf('table-header-text-2')).toBeCloseTo(text.y);
    expect(yOf('table-header-text-2-line2')).toBeCloseTo(text.y + text.fontSize * LINE_HEIGHT);
    expect(yOf('table-mark-2')).toBeCloseTo(mark!.y);
  });

  test('draws each value and tag at the height the layout gives', async () => {
    const state = {
      cols: ['Name', 'Burst'],
      rows: [['P1', 6], ['P2', 3]],
      hl: [[1, 1]],
      cellTag: { '1,1': 'next' },
      rowTag: { 0: 'done' },
    };
    const { cells } = layoutOf(state);
    const [named, plain, , tagged] = cells;
    await renderTable(state);
    const yOf = (testID: string): number => [screen.getByTestId(testID).props.y].flat()[0];
    // A value alone, in the middle of its row.
    expect(yOf('table-text-0-1')).toBeCloseTo(plain.value.y);
    // With a cell's tag, and with a row's tag.
    expect(yOf('table-text-1-1')).toBeCloseTo(tagged.value.y);
    expect(yOf('table-tag-1-1')).toBeCloseTo(tagged.tag!.y);
    expect(yOf('table-text-0-0')).toBeCloseTo(named.value.y);
    expect(yOf('table-tag-0-0')).toBeCloseTo(named.tag!.y);
  });

  test('takes a removed row off its height at once', async () => {
    const two = { cols: ['Name', 'Burst'], rows: [['P1', 6], ['P2', 3]] };
    const one = { cols: two.cols, rows: [['P1', 6]] };
    expect(layoutOf(one).rowHeight).toBe(layoutOf(two).rowHeight);
    await renderTable(two);
    await screen.rerender(<Table state={one} />);
    expect(drawingHeight()).toBe(layoutOf(one).height);
  });

  test('moves nothing when first drawn', async () => {
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderTable({ ...blocked, flash: [] });
    // No value is given somewhere else to start from.
    expect(moving.mock.calls.every((call) => call[2] === undefined)).toBe(true);
    const layout = layoutOf(blocked);
    expect(xOf('table-cell-1-1')).toBe(layout.cells[3].x);
    expect(screen.getByTestId('table-cell-1-1').props.y).toBe(layout.cells[3].y);
  });

  test.each([
    ['the phone asks for less motion', true, false],
    ['it is told to show the state at once', false, true],
  ])('sets the columns at once when %s', async (_name, lessMotion, instant) => {
    if (lessMotion) jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValueOnce(true);
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderTable(semaphore, instant);
    moving.mockClear();

    await screen.rerender(<Table state={blocked} instant={instant} />);
    expect(moving.mock.calls.map((call) => call[0])).toContain(layoutOf(blocked).headers[1].x);
    expect(moving.mock.calls.every((call) => call[1] === true)).toBe(true);
  });
});
