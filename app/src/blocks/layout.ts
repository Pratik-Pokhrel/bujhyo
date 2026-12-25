/**
 * Where the cells of a block go. Cells grow with the phone's font size setting
 * (plan, section 17) and wrap into rows that fit the available width, so text keeps
 * its real size instead of the whole drawing being scaled down to fit.
 */

export const CELL_SIZE = 44;
export const CELL_GAP = 8;
export const CELL_FONT_SIZE = 18;
/**
 * Room around the cells so the thickest outline (3 px, drawn centred on the cell edge) is not
 * cut off at the drawing's border.
 */
export const EDGE = 2;
/**
 * A block draws at most this many cells and leaves out the rest, which limits what one
 * oversized block can cost. It does not keep a whole scene within the working limit of about
 * 60 moving shapes (plan, section 17): a scene can have 3 actors, each with its own cap.
 */
export const MAX_CELLS = 32;

/** Width of one character as a share of the font size: an estimate, as nothing is measured. */
export const CHARACTER_WIDTH = 0.6;
/** Room left between a value and each side of its cell. */
export const TEXT_PADDING = 4;
/** A value is never drawn smaller than this; longer text overflows its cell (text.ts). */
export const MIN_FONT_SIZE = 10;
/**
 * The most characters a value can have and still fit its cell at the smallest font: 6, by the
 * estimated character width, so wide letters such as "WWWWWW" can still overflow. The content
 * build rejects longer values (schema/block-fields.ts). A larger font size setting only makes
 * cells bigger, so the default size is the tightest case.
 */
export const MAX_VALUE_LENGTH = Math.floor(
  (CELL_SIZE - 2 * TEXT_PADDING) / (CHARACTER_WIDTH * MIN_FONT_SIZE),
);

export type CellLayout = {
  /** Side of one square cell, in density-independent pixels. */
  size: number;
  gap: number;
  fontSize: number;
  columns: number;
  rows: number;
  /** Size of the whole drawing. */
  width: number;
  height: number;
  /** Top-left corner of cell `index`. */
  position: (index: number) => { x: number; y: number };
};

/**
 * @param belowCell extra height under every row of cells, for a caption such as a slot number.
 */
export function cellLayout(
  count: number,
  availableWidth: number,
  fontScale = 1,
  belowCell = 0,
): CellLayout {
  const scale = Math.max(1, fontScale);
  const size = Math.round(CELL_SIZE * scale);
  const gap = CELL_GAP;
  const fit = Math.floor((availableWidth - 2 * EDGE + gap) / (size + gap));
  const columns = Math.max(1, Math.min(Math.max(count, 1), fit));
  const rows = Math.max(1, Math.ceil(count / columns));
  const rowHeight = size + belowCell;

  return {
    size,
    gap,
    fontSize: Math.round(CELL_FONT_SIZE * scale),
    columns,
    rows,
    width: 2 * EDGE + columns * size + (columns - 1) * gap,
    height: 2 * EDGE + rows * rowHeight + (rows - 1) * gap,
    position: (index) => ({
      x: EDGE + (index % columns) * (size + gap),
      y: EDGE + Math.floor(index / columns) * (rowHeight + gap),
    }),
  };
}
