/** The text a block shows and says: labels, cell values and the font they are drawn in. */
import { Platform } from 'react-native';

/**
 * On the web, SVG text otherwise falls back to the browser's default serif font. This is the
 * font stack react-native-web gives its Text (measured in the browser on the block's label).
 * On Android and iOS, undefined means the system font.
 */
export const CELL_FONT_FAMILY = Platform.select({
  web: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  default: undefined,
});

/** A label is shown only when it is real text. */
export const readLabel = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined;

/** A cell's value as text: numbers and strings as they are, anything else as empty. */
export const cellText = (value: unknown): string =>
  typeof value === 'number' || typeof value === 'string' ? String(value) : '';

/** A cell's value as a screen reader says it: an empty cell is read out as "empty". */
export const spokenValue = (value: unknown): string => cellText(value).trim() || 'empty';

/** Width of one character as a share of the font size: an estimate, as nothing is measured. */
const CHARACTER_WIDTH = 0.6;
/** Room left between the text and each side of its cell. */
const TEXT_PADDING = 4;
const MIN_FONT_SIZE = 10;

/**
 * The font size for a value: `fontSize`, or smaller when the text would not fit inside the
 * cell. It never goes below 10 px, so text too long even at that size still overflows.
 */
export function cellFontSize(text: string, cellSize: number, fontSize: number): number {
  const room = cellSize - 2 * TEXT_PADDING;
  const fits = Math.floor(room / (CHARACTER_WIDTH * text.length));
  return Math.max(MIN_FONT_SIZE, Math.min(fontSize, fits));
}
