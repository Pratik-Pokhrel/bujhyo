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
