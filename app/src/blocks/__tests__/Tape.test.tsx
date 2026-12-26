import { fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Dimensions, processColor, useColorScheme } from 'react-native';

import { colors } from '@/theme/colors';

import { CELL_SIZE } from '../layout';
import * as motion from '../motion';
import { describeTape, readTape, Tape } from '../Tape';

// React Native's Jest setup replaces useColorScheme with a mock that answers 'light'.
const colorScheme = jest.mocked(useColorScheme);

const pages = { label: 'Pages requested', items: [7, 0, 1, 2], cursor: 2 };

/** Renders the tape and gives it a width, as the phone does after its first layout. */
async function renderTape(state: Record<string, unknown>, width = 320) {
  await render(<Tape state={state} />);
  await fireEvent.layout(screen.getByRole('image'), { width });
}

afterEach(() => {
  colorScheme.mockReturnValue('light');
  jest.restoreAllMocks();
});

describe('readTape', () => {
  test('reads the items, the cursor and the label', () => {
    expect(readTape(pages)).toEqual({ label: 'Pages requested', items: [7, 0, 1, 2], cursor: 2 });
  });

  test('ignores a cursor that does not point at an item', () => {
    for (const cursor of [-1, 4, 1.5, '2', null]) {
      expect(readTape({ items: [7, 0, 1, 2], cursor }).cursor).toBeUndefined();
    }
  });

  test('reads items it cannot use as an empty tape, and a blank label as none', () => {
    expect(readTape({ items: '7012', label: '  ' })).toEqual({
      label: undefined,
      items: [],
      cursor: undefined,
    });
  });

  test('reads no more than the first 32 items, and no cursor beyond them', () => {
    const items = Array.from({ length: 40 }, (_, index) => index);
    expect(readTape({ items }).items).toEqual(items.slice(0, 32));
    expect(readTape({ items, cursor: 31 }).cursor).toBe(31);
    expect(readTape({ items, cursor: 35 }).cursor).toBeUndefined();
  });
});

describe('describeTape', () => {
  test('says the label, every item and which one is current', () => {
    expect(describeTape(pages)).toBe('Pages requested: 7, 0, 1, 2. Current: 1, item 3 of 4.');
  });

  test('leaves out the current item when there is no cursor', () => {
    expect(describeTape({ items: [7, 0] })).toBe('Items: 7, 0.');
  });

  test('says "empty" for an empty item and "none" for an empty tape', () => {
    expect(describeTape({ items: [1, null, 0], cursor: 1 })).toBe(
      'Items: 1, empty, 0. Current: empty, item 2 of 3.',
    );
    expect(describeTape({})).toBe('Items: none.');
  });
});

describe('Tape', () => {
  test('is one image to a screen reader, described in one line', async () => {
    await renderTape(pages);
    expect(
      screen.getByRole('image', { name: 'Pages requested: 7, 0, 1, 2. Current: 1, item 3 of 4.' }),
    ).toBeOnTheScreen();
  });

  test('shows the label above the drawing', async () => {
    await renderTape(pages);
    expect(screen.getByText('Pages requested')).toBeOnTheScreen();
  });

  test('draws one cell per item once it knows its width', async () => {
    await render(<Tape state={pages} />);
    expect(screen.queryByTestId('tape-cell-0')).toBeNull();

    await fireEvent.layout(screen.getByRole('image'), { width: 320 });
    expect(screen.getAllByTestId(/^tape-cell-/)).toHaveLength(4);
  });

  test('starts with the cursor on the current item', async () => {
    await renderTape(pages);
    const cell = screen.getByTestId('tape-cell-2');
    const cursor = screen.getByTestId('tape-cursor');
    expect(cursor.props.x).toBe(cell.props.x);
    expect(cursor.props.y).toBe(cell.props.y);
  });

  test('has no cursor when no item is current', async () => {
    await renderTape({ items: [7, 0, 1, 2] });
    expect(screen.queryByTestId('tape-cursor')).toBeNull();
  });

  test('puts a cursor that appears straight on its item, without sliding in', async () => {
    const items = [7, 0, 1, 2];
    await render(<Tape state={{ items }} />);
    await fireEvent.layout(screen.getByRole('image'), { width: 320 });
    await screen.rerender(<Tape state={{ items, cursor: 3 }} />);
    const cell = screen.getByTestId('tape-cell-3');
    const cursor = screen.getByTestId('tape-cursor');
    expect(cursor.props.x).toBe(cell.props.x);
    expect(cursor.props.y).toBe(cell.props.y);
  });

  test('moves the cursor to the new item when the state changes', async () => {
    const moving = jest.spyOn(motion, 'useMovingValue');
    // Wide enough for 4 columns, so cell 3 differs from cell 0 across, not only down.
    await renderTape(pages, 400);
    moving.mockClear();

    await screen.rerender(<Tape state={{ ...pages, cursor: 3 }} />);
    const cell = screen.getByTestId('tape-cell-3');
    expect(cell.props.x).not.toBe(screen.getByTestId('tape-cell-0').props.x);
    expect(moving).toHaveBeenCalledWith(cell.props.x, false);
    expect(moving).toHaveBeenCalledWith(cell.props.y, false);
  });

  test('tells the cursor not to slide when the phone asks for less motion', async () => {
    jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValueOnce(true);
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderTape(pages, 400);
    moving.mockClear();

    await screen.rerender(<Tape state={{ ...pages, cursor: 3 }} />);
    const cell = screen.getByTestId('tape-cell-3');
    expect(moving).toHaveBeenCalledWith(cell.props.x, true);
    expect(moving).toHaveBeenCalledWith(cell.props.y, true);
    expect(moving).not.toHaveBeenCalledWith(expect.anything(), false);
  });

  test('jumps the cursor instead of sliding when told to show the state at once', async () => {
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderTape(pages, 400);
    moving.mockClear();

    await screen.rerender(<Tape state={{ ...pages, cursor: 3 }} instant />);
    const cell = screen.getByTestId('tape-cell-3');
    expect(moving).toHaveBeenCalledWith(cell.props.x, true);
    expect(moving).toHaveBeenCalledWith(cell.props.y, true);
    expect(moving).not.toHaveBeenCalledWith(expect.anything(), false);
  });

  test('draws the current item bold', async () => {
    await renderTape(pages);
    expect(screen.getByTestId('tape-value-2')).toHaveProp(
      'font',
      expect.objectContaining({ fontWeight: '700' }),
    );
    expect(screen.getByTestId('tape-value-1')).toHaveProp(
      'font',
      expect.objectContaining({ fontWeight: '400' }),
    );
  });

  test('grows the drawn cells with the phone font size', async () => {
    const { fontScale } = Dimensions.get('window');
    expect(fontScale).toBeGreaterThan(1);
    await renderTape(pages);
    expect(screen.getByTestId('tape-cell-0')).toHaveProp('width', Math.round(CELL_SIZE * fontScale));
  });

  test('uses the dark colours when the phone is in dark mode', async () => {
    colorScheme.mockReturnValue('dark');
    await renderTape(pages);
    expect(screen.getByText('Pages requested')).toHaveStyle({ color: colors.dark.textSecondary });
    expect(screen.getByTestId('tape-cell-0')).toHaveProp('fill', {
      type: 0,
      payload: processColor(colors.dark.cell),
    });
  });
});
