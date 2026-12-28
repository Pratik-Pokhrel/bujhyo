import { CHARACTER_WIDTH, EDGE, MIN_FONT_SIZE, TEXT_PADDING } from '../layout';
import {
  cellKey,
  cellString,
  DESCENT,
  describeTableData,
  layoutTable,
  MAX_TABLE_COLUMNS,
  MAX_TABLE_ROWS,
  readTable,
  tableTextWidth,
  THICK_OUTLINE,
  type PlacedText,
} from '../tableLayout';
import { LINE_HEIGHT } from '../timelineLayout';

/** A first come, first served process table, half filled in. */
const processes = {
  label: 'Processes',
  cols: ['Process', 'Arrival', 'Burst', 'Finish'],
  rows: [
    ['P1', 0, 6, 6],
    ['P2', 1, 3, null],
  ],
};

describe('readTable', () => {
  test('reads the header, the rows and the highlights', () => {
    const table = readTable({ ...processes, flash: [[0, 3]], hl: [[1, 1]], hlRows: [1] });
    expect(table.label).toBe('Processes');
    expect(table.cols).toEqual(['Process', 'Arrival', 'Burst', 'Finish']);
    expect(table.rows).toEqual([
      ['P1', 0, 6, 6],
      ['P2', 1, 3, null],
    ]);
    expect(table.flash).toEqual(new Set(['0,3']));
    expect(table.hl).toEqual(new Set(['1,1']));
    expect(table.hlRows).toEqual(new Set([1]));
  });

  test('gives every row one cell per column: short rows get empty cells, long rows are cut', () => {
    const table = readTable({ cols: ['A', 'B', 'C'], rows: [['x'], ['x', 'y', 'z', 'extra'], 'row'] });
    expect(table.rows).toEqual([
      ['x', null, null],
      ['x', 'y', 'z'],
      [null, null, null],
    ]);
  });

  test('reads no more columns and rows than it can draw', () => {
    const cols = Array.from({ length: 9 }, (_, index) => `C${index}`);
    const rows = Array.from({ length: 14 }, () => ['x']);
    const table = readTable({ cols, rows });
    expect(table.cols).toHaveLength(MAX_TABLE_COLUMNS);
    expect(table.rows).toHaveLength(MAX_TABLE_ROWS);
  });

  test('ignores highlights and tags that point outside the table, or are malformed', () => {
    const table = readTable({
      ...processes,
      flash: [[0, 9], [5, 0], [1, 2], 'x', [1]],
      hlRows: [4, 0, -1],
      cellTag: { '1,2': 'new', '7,0': 'far', nope: 'bad', '0,0': ' ' },
      rowTag: { 1: 'in use', 3: 'missing' },
      colMark: { 2: 'tested', 8: 'far' },
    });
    expect(table.flash).toEqual(new Set(['1,2']));
    expect(table.hlRows).toEqual(new Set([0]));
    expect(table.cellTags).toEqual(new Map([['1,2', 'new']]));
    expect(table.rowTags).toEqual(new Map([[1, 'in use']]));
    expect(table.colMarks).toEqual(new Map([[2, 'tested']]));
  });

  test('ignores keys with leading zeros', () => {
    const table = readTable({
      ...processes,
      cellTag: { '00,1': 'x', '0,01': 'y' },
      rowTag: { '00': 'z' },
      colMark: { '01': 'w' },
    });
    expect([table.cellTags.size, table.rowTags.size, table.colMarks.size]).toEqual([0, 0, 0]);
  });

  test('shows numbers as they are and anything else as empty', () => {
    expect([6, 'P1', null, undefined, NaN, {}].map(cellString)).toEqual(['6', 'P1', '', '', '', '']);
  });
});

describe('layoutTable', () => {
  test('fills the width with its columns, side by side', () => {
    const layout = layoutTable(readTable(processes), 288);
    const right = layout.headers.at(-1)!;
    expect(layout.headers[0].x).toBe(EDGE);
    expect(right.x + right.width).toBeCloseTo(288 - EDGE);
    for (const [index, header] of layout.headers.slice(1).entries()) {
      const before = layout.headers[index];
      expect(header.x).toBeCloseTo(before.x + before.width);
    }
    expect(layout.tooWide).toBeUndefined();
  });

  test('gives each row the same height under the header, and grows with the rows', () => {
    const layout = layoutTable(readTable(processes), 288);
    const [first, second] = [layout.cells[0], layout.cells[4]];
    expect(first.y).toBe(EDGE + layout.headerHeight);
    expect(second.y).toBe(first.y + layout.rowHeight);
    expect(layout.height).toBe(2 * EDGE + layout.headerHeight + 2 * layout.rowHeight);
  });

  test('shrinks texts to fit narrow columns, never below the smallest font', () => {
    const six = {
      cols: ['Process', 'Arrival', 'Burst', 'Start', 'Finish', 'Waiting'],
      rows: [['P1', 0, 6, 0, 6, 0]],
    };
    const layout = layoutTable(readTable(six), 288);
    expect(layout.tooWide).toBeUndefined();
    for (const header of layout.headers) {
      expect(header.text.fontSize).toBeGreaterThanOrEqual(MIN_FONT_SIZE);
      expect(header.text.fontSize).toBeLessThanOrEqual(12);
    }
    // Every text fits its column, with its padding.
    const texts = [
      ...layout.headers.map((header) => ({ ...header.text, width: header.width })),
      ...layout.cells.map((cell) => ({ ...cell.value, width: cell.width })),
    ];
    for (const { lines, fontSize, width } of texts) {
      for (const line of lines) {
        expect(tableTextWidth(line, fontSize) + 2 * TEXT_PADDING).toBeLessThanOrEqual(width + 1e-9);
      }
    }
  });

  test('splits a long header onto two lines when that lets it be bigger', () => {
    const table = readTable({ cols: ['Name', 'Remaining time'], rows: [['P1', 3]] });
    const layout = layoutTable(table, 100);
    expect(layout.headers[1].text.lines).toEqual(['Remaining', 'time']);
  });

  test('marks a table too wide even at the smallest font, naming its widest text', () => {
    const table = readTable({
      cols: ['A', 'B', 'C', 'D', 'E', 'F'],
      rows: [['blocked on empty', 'blocked on empty', 'blocked on empty', 'x', 'x', 'x']],
    });
    const layout = layoutTable(table, 288);
    expect(layout.tooWide).toEqual({
      needed: expect.any(Number),
      widest: { kind: 'cell', where: 'cell [0, 0]', text: 'blocked on empty' },
    });
    expect(layout.tooWide!.needed).toBeGreaterThan(288);
  });

  test('puts a tag under its value, and the row tag under the row name', () => {
    const table = readTable({ ...processes, hl: [[1, 2]], cellTag: { '1,2': 'compared' }, rowTag: { 0: 'done' } });
    const layout = layoutTable(table, 288);
    const tagged = layout.cells.find((cell) => cell.row === 1 && cell.column === 2)!;
    expect(tagged.tag?.lines).toEqual(['compared']);
    expect(tagged.tag!.y).toBeGreaterThan(tagged.value.y);
    expect(tagged.tag!.y).toBeLessThanOrEqual(tagged.y + tagged.height);
    const named = layout.cells.find((cell) => cell.row === 0 && cell.column === 0)!;
    expect(named.tag?.lines).toEqual(['done']);
    const plain = layout.cells.find((cell) => cell.row === 0 && cell.column === 1)!;
    expect(plain.tag).toBeUndefined();
    // Without a tag, the value sits in the middle of its cell.
    expect(plain.value.y).toBeGreaterThan(plain.y + plain.height / 2);
  });

  test('keeps its size and columns when a tag or a mark appears', () => {
    const cols = ['Process', 'Arrival', 'Burst', 'Start', 'Finish', 'Waiting'];
    const rows = [['P1', 0, 6, 0, 6, 0]];
    for (const scale of [1, 2]) {
      const shape = (fields: Record<string, unknown>) => {
        const layout = layoutTable(readTable({ cols, rows, ...fields }), 288, scale);
        return {
          columns: layout.headers.map(({ x, width }) => [x, width]),
          headerHeight: layout.headerHeight,
          rowHeight: layout.rowHeight,
          height: layout.height,
        };
      };
      const plain = shape({});
      // The longest tag there can be, in the last column of six.
      expect(shape({ cellTag: { '0,5': 'abcdefghijklmn' } })).toEqual(plain);
      expect(shape({ rowTag: { 0: 'abcdefghijklmn' } })).toEqual(plain);
      expect(shape({ colMark: { 5: 'abcdefghijklmn' } })).toEqual(plain);
    }
  });

  test('lists a tag or mark that does not fit its column, and draws one that does', () => {
    const table = readTable({ ...processes, cellTag: { '0,1': 'new' }, colMark: { 1: 'tested' } });
    const fits = layoutTable(table, 288);
    expect(fits.unfit).toEqual([]);
    expect(fits.headers[1].mark?.lines).toEqual(['tested']);
    const cols = ['A', 'B', 'C', 'D', 'E', 'F'];
    const rows = [['blocked', 'blocked', 'blocked', 'blocked', 'blocked', 'x']];
    const narrow = layoutTable(
      readTable({ cols, rows, cellTag: { '0,5': 'a long tag ab' }, colMark: { 5: 'a long mark ab' } }),
      288,
    );
    expect(narrow.tooWide).toBeUndefined();
    expect(narrow.unfit.map(({ kind, text }) => [kind, text])).toEqual([
      ['mark', 'a long mark ab'],
      ['tag', 'a long tag ab'],
    ]);
  });

  test('counts the padding when it says whether a tag fits', () => {
    // One column takes the whole width: ten characters at 10 px, the padding and the edges.
    const width = 10 * CHARACTER_WIDTH * MIN_FONT_SIZE + 2 * TEXT_PADDING + 2 * EDGE;
    const unfit = (tag: string) =>
      layoutTable(readTable({ cols: ['A'], rows: [['x']], cellTag: { '0,0': tag } }), width).unfit;
    expect(unfit('abcdefghij')).toEqual([]);
    expect(unfit('abcdefghijk')).toHaveLength(1);
  });

  test('keeps a tag in an empty cell inside its own row', () => {
    const cols = ['A', 'B', 'C', 'D', 'E', 'F'];
    const full = ['waited', 'waited', 'waited', 'waited', 'waited', 'waited'];
    const table = readTable({
      cols,
      rows: [full, ['waited', null, 'waited', 'waited', 'waited', 'waited']],
      cellTag: { '1,1': 'x' },
    });
    for (const scale of [1, 2]) {
      const layout = layoutTable(table, 288, scale);
      const cell = layout.cells.find(({ row, column }) => row === 1 && column === 1)!;
      expect(cell.value.fontSize).toBe(10);
      expect(cell.tag!.y + DESCENT * cell.tag!.fontSize).toBeLessThanOrEqual(cell.y + cell.height);
    }
  });

  test('never gives a tag a bigger font than its own value', () => {
    const cols = ['Name', 'State'];
    const rows = [['P1', 'a very long state ab'], ['P2', 'ok']];
    const layout = layoutTable(readTable({ cols, rows, cellTag: { '0,1': 'x', '1,1': 'x' } }), 150, 2);
    const [long, short] = [layout.cells[1], layout.cells[3]];
    expect(long.value.fontSize).toBeLessThan(short.value.fontSize);
    expect(long.tag!.fontSize).toBeLessThanOrEqual(long.value.fontSize);
    expect(short.tag!.fontSize).toBeGreaterThan(long.tag!.fontSize);
  });

  test('keeps a tag clear of the thick outline', () => {
    const cols = ['Process', 'Arrival'];
    for (const scale of [1, 2]) {
      const table = readTable({ cols, rows: [['P1', 0]], cellTag: { '0,1': 'x' } });
      const cell = layoutTable(table, 288, scale).cells[1];
      const bottom = cell.tag!.y + DESCENT * cell.tag!.fontSize;
      expect(bottom).toBeLessThanOrEqual(cell.y + cell.height - THICK_OUTLINE);
    }
  });

  test('puts the last line of every header on one baseline', () => {
    const table = readTable({ cols: ['Id', 'Remaining time left', 'Ok'], rows: [['P1', 3, 1]] });
    const headers = layoutTable(table, 140, 2).headers;
    expect(new Set(headers.map(({ text }) => text.fontSize)).size).toBeGreaterThan(1);
    const last = headers.map(({ text }) => text.y + (text.lines.length - 1) * text.fontSize * LINE_HEIGHT);
    for (const baseline of last) expect(baseline).toBeCloseTo(last[0]);
  });

  test('keeps every text of random tables inside its own cell or header', () => {
    // A fixed seed, so a failure can be run again.
    let seed = 12345;
    const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const upTo = (most: number) => 1 + Math.floor(random() * most);
    // Mostly short texts, so that many of the tables fit.
    // With spaces between some letters, so that headers can take two lines.
    const word = (most: number) => {
      const length = 1 + Math.floor(random() ** 3 * most);
      return Array.from({ length }, (_, at) =>
        at > 0 && at < length - 1 && random() < 0.2 ? ' ' : 'x',
      ).join('');
    };
    const some = <T,>(share: number, make: () => T): T | undefined => (random() < share ? make() : undefined);
    let checked = 0;
    let twoLineHeaders = 0;

    for (let round = 0; round < 400; round += 1) {
      const cols = Array.from({ length: upTo(MAX_TABLE_COLUMNS) }, () => word(16));
      const rows = Array.from({ length: upTo(MAX_TABLE_ROWS) }, () =>
        cols.map(() => some(0.8, () => word(24)) ?? null),
      );
      const cellTag: Record<string, string> = {};
      const rowTag: Record<string, string> = {};
      const colMark: Record<string, string> = {};
      rows.forEach((row, index) => {
        if (random() < 0.3) rowTag[index] = word(14);
        row.forEach((_, column) => {
          if (random() < 0.15) cellTag[`${index},${column}`] = word(14);
        });
      });
      cols.forEach((_, column) => {
        if (random() < 0.3) colMark[column] = word(14);
      });
      const table = readTable({ cols, rows, cellTag, rowTag, colMark });

      for (const width of [288, 380]) {
        for (const scale of [1, 1.3, 2]) {
          const layout = layoutTable(table, width, scale);
          if (layout.tooWide || layout.unfit.length > 0) continue;
          checked += 1;
          if (layout.headers.some(({ text }) => text.lines.length === 2)) twoLineHeaders += 1;
          const outside: string[] = [];
          const check = (
            text: PlacedText,
            box: { x: number; y: number; width: number; height: number },
            what: string,
          ) => {
            text.lines.forEach((line, index) => {
              if (line === '') return;
              const half = tableTextWidth(line, text.fontSize) / 2;
              const baseline = text.y + index * text.fontSize * LINE_HEIGHT;
              const inside =
                text.x - half >= box.x - 1e-6 &&
                text.x + half <= box.x + box.width + 1e-6 &&
                baseline - (1 - DESCENT) * text.fontSize >= box.y - 1e-6 &&
                baseline + DESCENT * text.fontSize <= box.y + box.height + 1e-6 &&
                text.fontSize >= MIN_FONT_SIZE;
              if (!inside) outside.push(`round ${round}, ${width}px x${scale}: ${what}`);
            });
          };
          for (const header of layout.headers) {
            const box = { x: header.x, y: EDGE, width: header.width, height: layout.headerHeight };
            check(header.text, box, `header ${header.column}`);
            if (header.mark) check(header.mark, box, `mark ${header.column}`);
          }
          for (const cell of layout.cells) {
            check(cell.value, cell, `value ${cell.row},${cell.column}`);
            if (cell.tag) check(cell.tag, cell, `tag ${cell.row},${cell.column}`);
          }
          expect(outside).toEqual([]);
        }
      }
    }
    expect(checked).toBeGreaterThan(300);
    expect(twoLineHeaders).toBeGreaterThan(20);
  });

  test('sets its heights by the fonts in use at a large font size setting', () => {
    const cols = ['A', 'B', 'C', 'D', 'E', 'F'];
    const rows = [['waited', 'waited', 'waited', 'waited', 'waited', 'waited']];
    const layout = layoutTable(readTable({ cols, rows, cellTag: { '0,1': 'x' } }), 288, 2);
    // Every cell shrank to 10 px, so the row is as low as that needs.
    expect(layout.cells.map((cell) => cell.value.fontSize)).toEqual([10, 10, 10, 10, 10, 10]);
    expect(layout.rowHeight).toBe(35);
    const tagged = layout.cells[1];
    expect(tagged.tag!.y - tagged.value.y).toBeLessThanOrEqual(1.5 * tagged.tag!.fontSize);
  });

  test('keeps a tag close under a big value, and inside its row', () => {
    const cols = ['Process', 'Arrival', 'Burst', 'Start', 'Finish', 'Waiting'];
    const layout = layoutTable(
      readTable({ cols, rows: [['P1', 0, 6, 0, 6, 0]], cellTag: { '0,1': 'x' } }),
      288,
      2,
    );
    const tagged = layout.cells[1];
    const gap = tagged.tag!.y - tagged.value.y;
    expect(gap).toBeLessThanOrEqual(1.5 * tagged.tag!.fontSize);
    expect(gap).toBeGreaterThan(tagged.tag!.fontSize);
    expect(tagged.tag!.y + 0.25 * tagged.tag!.fontSize).toBeLessThanOrEqual(tagged.y + tagged.height);
  });

  test('grows with the font size setting and keeps its width', () => {
    const normal = layoutTable(readTable(processes), 288);
    const large = layoutTable(readTable(processes), 288, 2);
    expect(large.height).toBeGreaterThan(normal.height);
    expect(large.width).toBe(normal.width);
    expect(large.tooWide).toBeUndefined();
  });

  test('draws an empty table without failing', () => {
    const layout = layoutTable(readTable({}), 288);
    expect(layout.headers).toEqual([]);
    expect(layout.cells).toEqual([]);
    expect(Number.isFinite(layout.height)).toBe(true);
  });
});

describe('describeTableData', () => {
  test('names a row with an empty first cell by its number, once', () => {
    const table = readTable({ cols: ['Name', 'Burst'], rows: [['P1', 6], [null, 3]], hlRows: [1], flash: [[1, 1]] });
    expect(describeTableData(table)).toBe(
      "Table. Columns: Name, Burst. P1: Burst 6. row 2: Burst 3. Just changed: row 2's Burst. Highlighted: row 2.",
    );
  });

  test('adds the row number when two rows share a name', () => {
    const table = readTable({ cols: ['Name', 'Burst'], rows: [['P', 6], ['P', 3], ['Q', 1]], hlRows: [1, 2] });
    expect(describeTableData(table)).toBe(
      'Table. Columns: Name, Burst. P (row 1): Burst 6. P (row 2): Burst 3. Q: Burst 1. Highlighted: P (row 2); row Q.',
    );
  });

  test('says the label, the columns, each row by its name, and what just changed', () => {
    const table = readTable({ ...processes, flash: [[1, 3]] });
    expect(describeTableData(table)).toBe(
      'Processes. Columns: Process, Arrival, Burst, Finish. P1: Arrival 0, Burst 6, Finish 6. ' +
        "P2: Arrival 1, Burst 3, Finish empty. Just changed: P2's Finish.",
    );
  });

  test('says marks, tags, highlighted cells and rows, and the footnote', () => {
    const table = readTable({
      ...processes,
      hl: [[0, 2]],
      hlRows: [1],
      cellTag: { '0,2': 'compared' },
      rowTag: { 1: 'in use' },
      colMark: { 1: 'tested' },
      footnote: 'Ties go to the lower number.',
    });
    expect(describeTableData(table)).toBe(
      'Processes. Columns: Process, Arrival (tested), Burst, Finish. ' +
        'P1: Arrival 0, Burst 6 (compared), Finish 6. P2 (in use): Arrival 1, Burst 3, Finish empty. ' +
        "Highlighted: P1's Burst; row P2. Ties go to the lower number.",
    );
  });

  test('lists the changed cells row by row, left to right, whatever order flash gives', () => {
    const table = readTable({ ...processes, flash: [[1, 2], [0, 3], [0, 1]] });
    expect(describeTableData(table)).toContain("Just changed: P1's Arrival; P1's Finish; P2's Burst.");
  });

  test('names a cell in the first column as the row name', () => {
    const table = readTable({ ...processes, flash: [[0, 0]] });
    expect(describeTableData(table)).toContain("Just changed: P1's name.");
  });

  test('uses the key format the other fields use', () => {
    expect(cellKey(2, 3)).toBe('2,3');
  });
});
