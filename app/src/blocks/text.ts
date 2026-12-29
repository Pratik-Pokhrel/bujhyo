/** The text a block shows and says: labels, cell values and the font they are drawn in. */
import { Platform } from 'react-native';

import { CHARACTER_WIDTH, MIN_FONT_SIZE, TEXT_PADDING } from './layout';

/**
 * Diagram text is monospace, like code: values line up, and every character is 0.6 of the font
 * size wide or a little less, which is the width the layouts assume (layout.ts,
 * CHARACTER_WIDTH), so a value that fits in the checks fits on screen. Each platform's own
 * monospace font; on the web a stack, as SVG text otherwise falls back to a serif font.
 */
export const CELL_FONT_FAMILY = Platform.select({
  web: 'ui-monospace, "Cascadia Mono", "SF Mono", Menlo, Consolas, "Roboto Mono", monospace',
  ios: 'Menlo',
  default: 'monospace',
});

/** A label is shown only when it is real text. */
export const readLabel = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined;

/** A cell's value as text: numbers and strings as they are, anything else as empty. */
export const cellText = (value: unknown): string =>
  typeof value === 'number' || typeof value === 'string' ? String(value) : '';

/** A cell's value as a screen reader says it: an empty cell is read out as "empty". */
export const spokenValue = (value: unknown): string => cellText(value).trim() || 'empty';

/**
 * The font size for a value: `fontSize`, or smaller when the text would not fit inside the
 * cell. It never goes below 10 px, so text too long even at that size still overflows.
 */
export function cellFontSize(text: string, cellSize: number, fontSize: number): number {
  const room = cellSize - 2 * TEXT_PADDING;
  const fits = Math.floor(room / (CHARACTER_WIDTH * text.length));
  return Math.max(MIN_FONT_SIZE, Math.min(fontSize, fits));
}
