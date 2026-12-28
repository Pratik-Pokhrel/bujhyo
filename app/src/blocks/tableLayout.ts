/**
 * Block 4, Table (plan, section 10): what a table shows and where each part goes. Pure functions
 * with no drawing code, so the app (Table.tsx) and the content build (schema/block-fields.ts)
 * work out the same layout.
 *
 * State: `cols` (the header texts), `rows` (rows of cells, left to right; the first cell names
 * the row; null is an empty cell), `colMark` ({ column: text }, a word under a column's header),
 * `footnote` (one line under the table) and `label`. These last until a later step changes them.
 * For one step only: `flash` ([row, column] cells changed at this step), `hl` ([row, column]
 * cells looked at without a change), `hlRows` (whole rows looked at), `cellTag`
 * ({ "row,column": text }, a word in a highlighted cell) and `rowTag` ({ row: text }, a word
 * under the row's name). Rows and columns are counted from 0; the header is not a row.
 */
import { CHARACTER_WIDTH, EDGE, MIN_FONT_SIZE, TEXT_PADDING } from './layout.ts';
import { fittingFont, LINE_HEIGHT, splitText } from './timelineLayout.ts';

export const MAX_TABLE_COLUMNS = 6;
export const MAX_TABLE_ROWS = 10;
export const MAX_HEADER = 16;
export const MAX_TABLE_CELL = 24;
export const MAX_TAG = 14;
/**
 * At most this many cells change at one step, which limits how many changed cells light up at once. It
 * does not limit what moves: a change in the column widths moves every cell, which in a big table
 * is more than the working limit of about 60 moving shapes (plan, section 17).
 */
export const MAX_FLASH_CELLS = 12;
/** A column's width comes out of a division, so an exact fit can be a hair under: allow that. */
const ROUNDING = 1e-6;
/** A row or column number as a key, such as in `rowTag`: no leading zeros. */
export const INDEX_KEY = /^(0|[1-9]\d*)$/;
/** A cell as a key, "row,column", such as in `cellTag`: no leading zeros. */
export const CELL_KEY = /^(0|[1-9]\d*),(0|[1-9]\d*)$/;

/** Sizes before the phone's font scale, in density-independent pixels. */
const CELL_FONT = 13;
const HEADER_FONT = 12;
const TAG_FONT = 10;
/** Room above and below the text in a cell or the header. */
const CELL_SPACE = 6;
/** The thick outline of a changed or looked-at cell or row, drawn just inside its edge. */
export const THICK_OUTLINE = 3;
/** How far letters such as "g" reach below the line, as a share of the font size: an estimate. */
export const DESCENT = 0.25;

/** A text's length in code points, so a character outside the basic plane counts once. */
export const characters = (text: string) => [...text].length;
/** Estimated width of a text, as nothing is measured (layout.ts). */
export const tableTextWidth = (text: string, fontSize: number) =>
  characters(text) * CHARACTER_WIDTH * fontSize;
/** How far under its value a tag's line goes: clear of its descenders, never far below. */
const tagGap = (tag: number, value: number) => Math.min(1.5 * tag, tag + DESCENT * value + 1);

export type CellValue = string | number | null;

export type TableData = {
  label?: string;
  cols: string[];
  /** Every row has one cell per column; a missing cell is empty (null). */
  rows: CellValue[][];
  flash: ReadonlySet<string>;
  hl: ReadonlySet<string>;
  hlRows: ReadonlySet<number>;
  cellTags: ReadonlyMap<string, string>;
  rowTags: ReadonlyMap<number, string>;
  colMarks: ReadonlyMap<number, string>;
  footnote?: string;
};

/** A cell's key in `flash`, `hl` and `cellTag`: "row,column". */
export const cellKey = (row: number, column: number) => `${row},${column}`;

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '';

const isIndex = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** A cell as the table shows it: text, or empty. */
export const cellString = (value: unknown): string =>
  typeof value === 'number' && Number.isFinite(value)
    ? String(value)
    : typeof value === 'string'
      ? value
      : '';

/** The cells of a list such as `flash`: [row, column] pairs inside the table, as keys. */
function cellSet(value: unknown, rows: number, columns: number): Set<string> {
  const keys = new Set<string>();
  for (const pair of Array.isArray(value) ? value : []) {
    if (!Array.isArray(pair) || pair.length !== 2) continue;
    const [row, column] = pair;
    if (isIndex(row) && isIndex(column) && row < rows && column < columns) {
      keys.add(cellKey(row, column));
    }
  }
  return keys;
}

/** The entries of an object such as `rowTag` whose key is a whole number below `count`. */
function indexMap(value: unknown, count: number): Map<number, string> {
  const map = new Map<number, string>();
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return map;
  for (const [key, text] of Object.entries(value)) {
    if (!INDEX_KEY.test(key) || !isText(text)) continue;
    const index = Number(key);
    if (index < count) map.set(index, text);
  }
  return map;
}

/**
 * The table in a state, keeping only what can be drawn: at most MAX_TABLE_COLUMNS columns and
 * MAX_TABLE_ROWS rows, each row cut or filled to one cell per column, and highlights and tags
 * that point inside the table. The app ignores the rest, so an older app still shows a newer
 * lesson; the content build rejects it.
 */
export function readTable(state: Readonly<Record<string, unknown>>): TableData {
  const cols = (Array.isArray(state.cols) ? state.cols : [])
    .slice(0, MAX_TABLE_COLUMNS)
    .map((text) => (isText(text) ? text : ''));
  const rows = (Array.isArray(state.rows) ? state.rows : [])
    .slice(0, MAX_TABLE_ROWS)
    .map((row) => {
      const cells: unknown[] = Array.isArray(row) ? row : [];
      return cols.map((_, column) => {
        const value = cells[column];
        return typeof value === 'number' || typeof value === 'string' ? value : null;
      });
    });

  const cellTags = new Map<string, string>();
  const tags = state.cellTag;
  if (typeof tags === 'object' && tags !== null && !Array.isArray(tags)) {
    for (const [key, text] of Object.entries(tags)) {
      const match = CELL_KEY.exec(key);
      if (match === null || !isText(text)) continue;
      const [row, column] = [Number(match[1]), Number(match[2])];
      if (row < rows.length && column < cols.length) cellTags.set(cellKey(row, column), text);
    }
  }

  return {
    label: isText(state.label) ? state.label : undefined,
    cols,
    rows,
    flash: cellSet(state.flash, rows.length, cols.length),
    hl: cellSet(state.hl, rows.length, cols.length),
    hlRows: new Set(
      (Array.isArray(state.hlRows) ? state.hlRows : []).filter(
        (row): row is number => isIndex(row) && row < rows.length,
      ),
    ),
    cellTags,
    rowTags: indexMap(state.rowTag, rows.length),
    colMarks: indexMap(state.colMark, cols.length),
    footnote: isText(state.footnote) ? state.footnote : undefined,
  };
}

/** Where a text goes and how big it is. `lines` has one line, or two for a header. */
export type PlacedText = { lines: string[]; fontSize: number; x: number; y: number };

export type PlacedCell = {
  row: number;
  column: number;
  x: number;
  y: number;
  width: number;
  height: number;
  value: PlacedText;
  /** The cell's tag, or the row's tag in the row's first cell, under the value. */
  tag?: PlacedText;
};

export type PlacedHeader = {
  column: number;
  x: number;
  width: number;
  text: PlacedText;
  mark?: PlacedText;
};

/** Where a text is: a header, a column's mark, a cell's value, or a tag. */
export type TextPlace = { kind: 'header' | 'mark' | 'cell' | 'tag'; where: string; text: string };

export type TableLayout = {
  width: number;
  height: number;
  headerHeight: number;
  /** The baseline of every header's last line. */
  headerBaseline: number;
  /** The top of the line for the column marks, under the headers. */
  markTop: number;
  rowHeight: number;
  headers: PlacedHeader[];
  cells: PlacedCell[];
  /**
   * Set when the headers and cells do not fit even with every text at the smallest font, which
   * the content build rejects: the width the table needs, and the text that needs the most room.
   */
  tooWide?: { needed: number; widest: TextPlace };
  /**
   * Tags and column marks that do not fit their column even at the smallest font; the content
   * build rejects them. Empty when the table is `tooWide`.
   */
  unfit: TextPlace[];
};

/** Where in its column a text fits best: one line, or two for a header, at the largest font. */
function fitText(text: string, room: number, most: number, twoLines: boolean) {
  const oneLine = fittingFont(characters(text), room, most);
  if (oneLine >= most || !twoLines) return { lines: [text], fontSize: oneLine };
  const halves = splitText(text);
  if (halves === undefined) return { lines: [text], fontSize: oneLine };
  const twoLine = fittingFont(Math.max(...halves.map(characters)), room, most);
  return twoLine > oneLine ? { lines: halves, fontSize: twoLine } : { lines: [text], fontSize: oneLine };
}

/** The narrowest a column can be with every text in it at the smallest font. */
function narrowest(texts: { text: string; twoLines: boolean }[]) {
  return Math.max(
    0,
    ...texts.map(({ text, twoLines }) => {
      const halves = twoLines ? splitText(text) : undefined;
      const longest = halves ? Math.max(...halves.map(characters)) : characters(text);
      return longest * CHARACTER_WIDTH * MIN_FONT_SIZE;
    }),
  );
}

/**
 * Columns share the width: each gets the room its widest header or cell wants at the usual font
 * when they all fit; otherwise they shrink towards the room those texts need at the smallest font.
 * A table that does not fit even then is marked `tooWide`, and the content build rejects it.
 *
 * Tags and column marks never change the table's size: they take no part in the column widths,
 * and every row and the header always keep a line for them. The widths do not depend on the
 * phone's font size setting either, so a text that fits at the smallest font fits at every font
 * size. With a larger setting, texts grow only as far as their columns allow, and the heights
 * follow the fonts actually used.
 */
export function layoutTable(table: TableData, availableWidth: number, fontScale = 1): TableLayout {
  const scale = Math.max(1, fontScale);
  const cellFont = Math.round(CELL_FONT * scale);
  const headerFont = Math.round(HEADER_FONT * scale);
  const tagFont = Math.max(MIN_FONT_SIZE, Math.round(TAG_FONT * scale));
  const width = Math.max(availableWidth, 2 * EDGE + 1);
  const room = width - 2 * EDGE;
  const columns = table.cols.length;

  // What each column must hold: its header and every cell in it.
  const contents = table.cols.map((header, column) => {
    const texts: { text: string; twoLines: boolean; font: number; place: TextPlace }[] = [
      { text: header, twoLines: true, font: HEADER_FONT, place: { kind: 'header', where: `column ${column}`, text: header } },
    ];
    table.rows.forEach((row, index) => {
      const value = cellString(row[column]);
      texts.push({ text: value, twoLines: false, font: CELL_FONT, place: { kind: 'cell', where: `cell [${index}, ${column}]`, text: value } });
    });
    return texts;
  });
  const needed = contents.map((texts) => narrowest(texts) + 2 * TEXT_PADDING);
  const wanted = contents.map((texts, column) =>
    Math.max(
      needed[column],
      ...texts.map(({ text, font }) => tableTextWidth(text, font) + 2 * TEXT_PADDING),
    ),
  );
  const sum = (list: number[]) => list.reduce((total, value) => total + value, 0);
  let widths: number[];
  if (columns === 0) {
    widths = [];
  } else if (sum(wanted) <= room) {
    // Spare room is shared in proportion to what each column wants.
    widths = wanted.map((value) => value + ((room - sum(wanted)) * value) / sum(wanted));
  } else if (sum(needed) <= room) {
    const give = (room - sum(needed)) / (sum(wanted) - sum(needed));
    widths = needed.map((value, column) => value + (wanted[column] - value) * give);
  } else {
    widths = needed.map((value) => (value * room) / sum(needed));
  }
  const lefts = widths.map((_, column) => EDGE + sum(widths.slice(0, column)));

  let tooWide: TableLayout['tooWide'];
  if (sum(needed) > room) {
    const all = contents.flat();
    const widest = all.reduce((best, item) =>
      narrowest([item]) > narrowest([best]) ? item : best,
    );
    tooWide = { needed: Math.ceil(sum(needed) + 2 * EDGE), widest: widest.place };
  }

  /** A text set in its column at the largest font that fits, never below the smallest. */
  const place = (text: string, column: number, most: number, twoLines: boolean) => {
    const fitted = fitText(text, widths[column] - 2 * TEXT_PADDING, most, twoLines);
    return { lines: fitted.lines, fontSize: Math.max(MIN_FONT_SIZE, fitted.fontSize) };
  };

  const headerTexts = table.cols.map((header, column) => place(header, column, headerFont, true));
  const values = table.rows.map((row) =>
    row.map((value, column) => place(cellString(value), column, cellFont, false)),
  );
  // The largest fonts in use, which the heights follow. An empty text does not count.
  const largest = (texts: { lines: string[]; fontSize: number }[], most: number) => {
    const sizes = texts.filter((text) => text.lines.join('') !== '').map((text) => text.fontSize);
    return sizes.length > 0 ? Math.max(...sizes) : most;
  };
  const headerSize = largest(headerTexts, headerFont);
  const headerLine = headerSize * LINE_HEIGHT;
  const cellSize = largest(values.flat(), cellFont);
  // A tag or a mark is never bigger than the biggest cell text.
  const tagMost = Math.min(tagFont, cellSize);
  const tagLine = tagMost * LINE_HEIGHT;
  const headerHeight = Math.ceil(2 * headerLine + tagLine + 2 * CELL_SPACE);
  // Room under the biggest value for a tag's line, its descenders and the thick outline.
  const tagged = CELL_SPACE + cellSize + tagGap(tagMost, cellSize) + DESCENT * tagMost + THICK_OUTLINE;
  const rowHeight = Math.ceil(Math.max(cellSize * LINE_HEIGHT + tagLine + 2 * CELL_SPACE, tagged));

  // Every header's last line is on the same baseline, at the bottom of the two-line room, with
  // the mark's line under it.
  const headerBaseline = EDGE + CELL_SPACE + headerLine + headerSize;
  const markTop = EDGE + CELL_SPACE + 2 * headerLine;

  const unfit: TextPlace[] = [];
  /** A tag or mark in its column; it is listed in `unfit` when even the smallest font is too big. */
  const placeTag = (column: number, spot: TextPlace, most: number) => {
    if (!tooWide && tableTextWidth(spot.text, MIN_FONT_SIZE) + 2 * TEXT_PADDING > widths[column] + ROUNDING) {
      unfit.push(spot);
    }
    return place(spot.text, column, most, false);
  };

  const headers: PlacedHeader[] = table.cols.map((_, column) => {
    const x = lefts[column] + widths[column] / 2;
    const fitted = headerTexts[column];
    const firstBaseline = headerBaseline - (fitted.lines.length - 1) * fitted.fontSize * LINE_HEIGHT;
    const text = { ...fitted, x, y: firstBaseline };
    const markText = table.colMarks.get(column);
    if (!markText) return { column, x: lefts[column], width: widths[column], text };
    const mark = placeTag(column, { kind: 'mark', where: `column ${column}`, text: markText }, tagMost);
    const markY = markTop + mark.fontSize;
    return { column, x: lefts[column], width: widths[column], text, mark: { ...mark, x, y: markY } };
  });

  const cells: PlacedCell[] = table.rows.flatMap((row, rowIndex) =>
    row.map((_, column) => {
      const y = EDGE + headerHeight + rowIndex * rowHeight;
      const x = lefts[column];
      const centre = x + widths[column] / 2;
      // An empty value takes no room of its own, so it counts as the biggest text in use.
      const value = values[rowIndex][column];
      const fitted = cellString(row[column]) === '' ? { ...value, fontSize: cellSize } : value;
      const cellTag = table.cellTags.get(cellKey(rowIndex, column));
      const tagText = cellTag ?? (column === 0 ? table.rowTags.get(rowIndex) : undefined);
      const box = { row: rowIndex, column, x, y, width: widths[column], height: rowHeight };
      if (!tagText) {
        // Without a tag the value sits in the middle of its cell.
        const middle = y + rowHeight / 2 + fitted.fontSize * 0.35;
        return { ...box, value: { ...fitted, x: centre, y: middle } };
      }
      const where = cellTag === undefined ? `row ${rowIndex}` : `cell [${rowIndex}, ${column}]`;
      // A tag is never bigger than the value it belongs to.
      const tag = placeTag(column, { kind: 'tag', where, text: tagText }, Math.min(tagMost, fitted.fontSize));
      const valueY = y + CELL_SPACE + fitted.fontSize;
      const tagY = valueY + tagGap(tag.fontSize, fitted.fontSize);
      return { ...box, value: { ...fitted, x: centre, y: valueY }, tag: { ...tag, x: centre, y: tagY } };
    }),
  );

  return {
    width,
    height: 2 * EDGE + headerHeight + table.rows.length * rowHeight,
    headerHeight,
    headerBaseline,
    markTop,
    rowHeight,
    headers,
    cells,
    unfit,
    ...(tooWide ? { tooWide } : null),
  };
}

/**
 * The line a screen reader says, e.g. "Processes. Columns: Process, Arrival, Burst. P1: Arrival
 * 0, Burst 6. P2: Arrival 1, Burst 3. Just changed: P2's Burst." A row is named by its first
 * cell, or "row 2" when that is empty, with the number added when rows share a name ("P (row 2)");
 * an empty cell is read as "empty".
 */
export function describeTableData(table: TableData): string {
  const spoken = (value: CellValue) => cellString(value).trim() || 'empty';
  const firstCells = table.rows.map((row) => cellString(row[0]).trim());
  const isShared = (row: number) => firstCells.indexOf(firstCells[row]) !== firstCells.lastIndexOf(firstCells[row]);
  const rowName = (row: number) => {
    const name = firstCells[row];
    if (!name) return `row ${row + 1}`;
    return isShared(row) ? `${name} (row ${row + 1})` : name;
  };
  // "row P1", but not "row row 2" or "row P (row 2)".
  const wholeRow = (row: number) =>
    firstCells[row] && !isShared(row) ? `row ${rowName(row)}` : rowName(row);
  const header = (column: number) => table.cols[column]?.trim() || `column ${column + 1}`;
  const parts = [`${table.label ?? 'Table'}.`];
  if (table.cols.length > 0) {
    const named = table.cols.map((col, column) => {
      const mark = table.colMarks.get(column);
      return mark ? `${header(column)} (${mark})` : header(column);
    });
    parts.push(`Columns: ${named.join(', ')}.`);
  }
  table.rows.forEach((row, index) => {
    const tag = table.rowTags.get(index);
    const cells = row.slice(1).map((value, offset) => {
      const cellTag = table.cellTags.get(cellKey(index, offset + 1));
      const said = `${header(offset + 1)} ${spoken(value)}`;
      return cellTag ? `${said} (${cellTag})` : said;
    });
    const firstTag = table.cellTags.get(cellKey(index, 0));
    const name = `${rowName(index)}${tag ? ` (${tag})` : ''}${firstTag ? ` (${firstTag})` : ''}`;
    parts.push(cells.length > 0 ? `${name}: ${cells.join(', ')}.` : `${name}.`);
  });

  const listed = (keys: ReadonlySet<string>) =>
    [...keys]
      .map((key) => key.split(',').map(Number) as [number, number])
      .sort((a, b) => a[0] - b[0] || a[1] - b[1])
      .map(([row, column]) =>
        column === 0 ? `${rowName(row)}'s name` : `${rowName(row)}'s ${header(column)}`,
      )
      .join('; ');
  const changed = listed(table.flash);
  if (changed) parts.push(`Just changed: ${changed}.`);
  const pointed = listed(table.hl);
  const rows = [...table.hlRows].sort((a, b) => a - b).map(wholeRow);
  const looked = [pointed, ...rows].filter(Boolean).join('; ');
  if (looked) parts.push(`Highlighted: ${looked}.`);
  if (table.footnote) parts.push(table.footnote);
  return parts.join(' ');
}
