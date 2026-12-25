import {
  CELL_FONT_SIZE,
  CELL_SIZE,
  CHARACTER_WIDTH,
  MAX_VALUE_LENGTH,
  TEXT_PADDING,
} from '../layout';
import { cellFontSize, cellText, spokenValue } from '../text';

describe('cell values', () => {
  test('numbers and strings show as they are, anything else as an empty cell', () => {
    expect([7, 0, 'A', null, undefined, true, {}, [1]].map(cellText)).toEqual([
      '7',
      '0',
      'A',
      '',
      '',
      '',
      '',
      '',
    ]);
  });

  test('a screen reader says "empty" for an empty cell', () => {
    expect([7, 0, 'A', null, '', ' '].map(spokenValue)).toEqual([
      '7',
      '0',
      'A',
      'empty',
      'empty',
      'empty',
    ]);
  });
});

describe('cellFontSize', () => {
  test('keeps the full size for text that fits, and for an empty cell', () => {
    expect(cellFontSize('7', 44, 18)).toBe(18);
    expect(cellFontSize('', 44, 18)).toBe(18);
  });

  test('shrinks text that would not fit inside the cell', () => {
    // 36 px of room for 5 characters of 0.6 x the font size each.
    expect(cellFontSize('12345', 44, 18)).toBe(12);
  });

  test('never goes below 10', () => {
    expect(cellFontSize('a very long value indeed', 44, 18)).toBe(10);
  });

  test('fits a value of MAX_VALUE_LENGTH characters in a default cell, and not one more', () => {
    // The content build rejects longer values. The fit goes by the estimated character width,
    // so it is no guarantee: wide letters can still overflow their cell.
    const width = (length: number) =>
      CHARACTER_WIDTH * length * cellFontSize('8'.repeat(length), CELL_SIZE, CELL_FONT_SIZE);
    const room = CELL_SIZE - 2 * TEXT_PADDING;
    expect(MAX_VALUE_LENGTH).toBe(6);
    expect(width(MAX_VALUE_LENGTH)).toBeLessThanOrEqual(room);
    expect(width(MAX_VALUE_LENGTH + 1)).toBeGreaterThan(room);
  });
});
