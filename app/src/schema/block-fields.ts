import { MAX_CELLS, MAX_VALUE_LENGTH } from '../blocks/layout.ts';
import {
  axisProblem,
  BAR_STYLES,
  layoutTimeline,
  MAX_BAR_TEXT,
  MAX_BARS,
  MAX_FOOTNOTE,
  MAX_LANE_NAME,
  MAX_LANES,
  MAX_MARKERS,
  readTimeline,
  REFERENCE_WIDTH,
  spanProblem,
} from '../blocks/timelineLayout.ts';
import {
  CELL_KEY,
  cellKey,
  characters,
  INDEX_KEY,
  layoutTable,
  MAX_FLASH_CELLS,
  MAX_HEADER,
  MAX_TABLE_CELL,
  MAX_TABLE_COLUMNS,
  MAX_TABLE_ROWS,
  MAX_TAG,
  readTable,
  type TextPlace,
} from '../blocks/tableLayout.ts';
import { sceneAt, STEP_ONLY_FIELDS } from '../player/scene.ts';
import type { ActorState, SceneActor, SceneStep } from '../player/scene.ts';
import { MAX_LABEL } from './lesson.ts';
import type { BLOCK_TYPES } from './lesson.ts';

/**
 * The fields of each built block (plan, section 10), and the content build's checks on
 * them: every value where the lesson writes it, then the state of every actor at every
 * step, computed the way the app computes it (player/scene.ts). Only the content build
 * is this strict. The app ignores what a block cannot use, so an older app still shows
 * a newer lesson.
 *
 * Add a block here when it is built: a lesson file can use only the blocks listed here.
 */

type BlockType = (typeof BLOCK_TYPES)[number];

/** Problems with one value, each as "<path>: <message>". */
type FieldCheck = (path: string, value: unknown) => string[];

/** A problem in the state at a step, and the fields whose values make it. */
type LastingProblem = { problem: string; fields: readonly string[] };

type BlockRules = {
  /** The lesson engine that first drew this block: a lesson using it needs this `minEngine`. */
  engine: number;
  /** The fields the block reads, besides `label`. */
  fields: Readonly<Record<string, FieldCheck>>;
  /**
   * Problems in the state shown at a step, which last until a later step changes them. Each
   * is reported when it first shows, and again at every step that writes a field behind it.
   */
  state: (state: ActorState) => LastingProblem[];
  /** Problems with the step-only fields, which show at the step that sets them and no longer. */
  stepState?: (state: ActorState) => string[];
};

const isWhole = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value);

const isIndex = (value: unknown): value is number => isWhole(value) && value >= 0;

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/**
 * What is wrong with a value in a cell, if anything. It must be a number or a string, short
 * enough to be drawn inside the cell, or null for an empty one.
 */
function cellProblem(value: unknown): string | undefined {
  if (value === null) return undefined;
  if (typeof value === 'string') {
    if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)) {
      return 'must not contain line breaks, tabs or other control characters';
    }
    // Default-ignorable characters, such as a zero-width space, draw nothing on their own.
    if (value.replace(/\p{DI}/gu, '').trim() === '') {
      return 'must not be blank; write null for an empty cell';
    }
    if (value.length <= MAX_VALUE_LENGTH) return undefined;
  } else if (Number.isFinite(value) && String(value).length <= MAX_VALUE_LENGTH) {
    return undefined;
  }
  return `must be a number or a string of at most ${MAX_VALUE_LENGTH} characters, or null for an empty cell`;
}

const cellValues: FieldCheck = (path, value) => {
  if (!Array.isArray(value) || value.length > MAX_CELLS) {
    return [`${path}: must be a list of at most ${MAX_CELLS} values`];
  }
  return value.flatMap((item, index) => {
    const problem = cellProblem(item);
    return problem === undefined ? [] : [`${path}.${index}: ${problem}`];
  });
};

const label: FieldCheck = (path, value) =>
  typeof value === 'string' && value.trim() !== '' && value.length <= MAX_LABEL
    ? []
    : [`${path}: must be text of at most ${MAX_LABEL} characters, not blank`];

/**
 * Text of at most `max` characters on one line, not blank. `count` says what a character is: by
 * default a UTF-16 unit; tables count code points (tableLayout.ts, characters).
 */
const lineOfText =
  (max: number, count = (text: string) => text.length): FieldCheck =>
  (path, value) => {
    if (typeof value !== 'string' || value.trim() === '' || count(value) > max) {
      return [`${path}: must be text of at most ${max} characters, not blank`];
    }
    if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)) {
      return [`${path}: must not contain line breaks, tabs or other control characters`];
    }
    return [];
  };

/** A list of different indexes, counted from 0, of the things named by `noun`. */
const indexList =
  (noun: string): FieldCheck =>
  (path, value) =>
    Array.isArray(value) &&
    value.every((index) => isIndex(index)) &&
    new Set(value).size === value.length
      ? []
      : [`${path}: must be a list of different ${noun} indexes, counted from 0`];

const BAR_FIELDS = ['lane', 'start', 'end', 'text', 'style'];

const bars: FieldCheck = (path, value) => {
  if (!Array.isArray(value) || value.length > MAX_BARS) {
    return [`${path}: must be a list of at most ${MAX_BARS} bars`];
  }
  return value.flatMap((bar, index) => {
    const at = `${path}.${index}`;
    if (!isPlainObject(bar)) return [`${at}: must be an object with lane, start, end and text`];
    const problems = Object.keys(bar)
      .filter((field) => !BAR_FIELDS.includes(field))
      .map((field) => `unknown field "${at}.${field}" (check the spelling)`);
    if (typeof bar.lane !== 'string' || bar.lane.trim() === '') {
      problems.push(`${at}.lane: must be the name of one of the lanes`);
    }
    for (const field of ['start', 'end']) {
      if (!isNumber(bar[field])) problems.push(`${at}.${field}: must be a number`);
    }
    problems.push(...lineOfText(MAX_BAR_TEXT)(`${at}.text`, bar.text));
    if (bar.style !== undefined && !(BAR_STYLES as readonly unknown[]).includes(bar.style)) {
      problems.push(`${at}.style: must be one of ${BAR_STYLES.map((style) => `"${style}"`).join(', ')}`);
    }
    return problems;
  });
};

/** Problems in what a timeline shows at a step (timelineLayout.ts says what each field means). */
function timelineState(state: ActorState): LastingProblem[] {
  const problems: LastingProblem[] = [];
  const { axis, lanes, marker } = state;
  const slots = state.slots === true;
  if (axis === undefined) problems.push({ problem: 'is a timeline without "axis"', fields: ['axis'] });
  if (lanes === undefined) {
    problems.push({ problem: 'is a timeline without "lanes"', fields: ['lanes'] });
  }
  // A malformed axis is reported where it is written; only what "slots" adds is reported here.
  const axisWritten = axisProblem(axis, false) === undefined;
  const axisWithSlots = axisWritten ? axisProblem(axis, slots) : undefined;
  if (axisWithSlots !== undefined) {
    problems.push({ problem: `has an axis that ${axisWithSlots}`, fields: ['axis', 'slots'] });
  }
  if (!axisWritten || axisWithSlots !== undefined) return problems;
  const [first, last] = axis as [number, number];
  const laneNames = Array.isArray(lanes) ? lanes : [];

  const placed: { index: number; lane: string; start: number; end: number }[] = [];
  (Array.isArray(state.bars) ? state.bars : []).forEach((bar, index) => {
    if (!isPlainObject(bar)) return;
    if (typeof bar.lane === 'string' && bar.lane.trim() !== '' && !laneNames.includes(bar.lane)) {
      problems.push({
        problem: `bar ${index} is in lane "${bar.lane}", which is not one of the lanes`,
        fields: ['bars', 'lanes'],
      });
    }
    if (isNumber(bar.start) && isNumber(bar.end)) {
      const span = spanProblem(bar.start, bar.end, first, last, slots);
      if (span !== undefined) {
        problems.push({ problem: `bar ${index} ${span}`, fields: ['bars', 'axis', 'slots'] });
      } else if (typeof bar.lane === 'string' && laneNames.includes(bar.lane)) {
        placed.push({ index, lane: bar.lane, start: bar.start, end: bar.end });
      }
    }
  });

  // Two bars over one another in a lane would draw one text over the other.
  placed.forEach((a, i) => {
    for (const b of placed.slice(i + 1)) {
      // With "slots" a bar fills its end column too.
      const overlap = slots
        ? a.start <= b.end && b.start <= a.end
        : a.start < b.end && b.start < a.end;
      if (a.lane === b.lane && overlap) {
        problems.push({
          problem: `bars ${a.index} and ${b.index} overlap in lane "${a.lane}"`,
          fields: ['bars', 'lanes', 'axis', 'slots'],
        });
      }
    }
  });

  if (Array.isArray(marker)) {
    const between = marker.filter((value) => isNumber(value) && !Number.isInteger(value));
    if (slots && between.length > 0) {
      problems.push({
        problem: `marker ${between.join(', ')} must be a whole number when "slots" is true`,
        fields: ['marker', 'slots'],
      });
    }
    const outside = marker.filter((value) => isNumber(value) && (value < first || value > last));
    if (outside.length > 0) {
      problems.push({
        problem: `marker ${outside.join(', ')} is outside the axis (${first} to ${last})`,
        fields: ['marker', 'axis'],
      });
    }
  }

  // Text too long for its bar goes above it, where it must not run into its neighbour's, at the
  // usual font size and at twice it.
  const timeline = readTimeline(state);
  const reported = new Set<string>();
  for (const fontScale of [1, 2]) {
    for (const [a, b] of layoutTimeline(timeline, REFERENCE_WIDTH, fontScale).clashes) {
      if (reported.has(`${a},${b}`)) continue;
      reported.add(`${a},${b}`);
      const larger = fontScale > 1 ? ' at twice the font size' : '';
      problems.push({
        problem: `the texts of bars ${a} and ${b} run into each other on a 320 px wide phone${larger}; shorten them or make the bars wider`,
        fields: ['bars', 'axis', 'lanes', 'slots'],
      });
    }
  }
  return problems;
}

/** What is wrong with a table cell, if anything: a number, a short line of text, or null. */
function tableCellProblem(value: unknown): string | undefined {
  if (value === null) return undefined;
  if (typeof value === 'number') {
    return Number.isFinite(value) && String(value).length <= MAX_TABLE_CELL
      ? undefined
      : `must be a number of at most ${MAX_TABLE_CELL} characters`;
  }
  if (typeof value !== 'string') {
    return `must be a number or a string of at most ${MAX_TABLE_CELL} characters, or null for an empty cell`;
  }
  if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value)) {
    return 'must not contain line breaks, tabs or other control characters';
  }
  if (value.replace(/\p{DI}/gu, '').trim() === '') return 'must not be blank; write null for an empty cell';
  return characters(value) <= MAX_TABLE_CELL ? undefined : `must be at most ${MAX_TABLE_CELL} characters`;
}

const tableCols: FieldCheck = (path, value) => {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_TABLE_COLUMNS) {
    return [`${path}: must be a list of 1 to ${MAX_TABLE_COLUMNS} header texts`];
  }
  return value.flatMap((text, index) => lineOfText(MAX_HEADER, characters)(`${path}.${index}`, text));
};

const tableRows: FieldCheck = (path, value) => {
  if (!Array.isArray(value) || value.length > MAX_TABLE_ROWS) {
    return [`${path}: must be a list of at most ${MAX_TABLE_ROWS} rows`];
  }
  return value.flatMap((row, index) => {
    if (!Array.isArray(row) || row.length === 0 || row.length > MAX_TABLE_COLUMNS) {
      return [`${path}.${index}: must be a list of 1 to ${MAX_TABLE_COLUMNS} cells`];
    }
    return row.flatMap((cell, column) => {
      const problem = tableCellProblem(cell);
      return problem === undefined ? [] : [`${path}.${index}.${column}: ${problem}`];
    });
  });
};

/** A list of different [row, column] cells, counted from 0. */
const cellList: FieldCheck = (path, value) => {
  const pairs =
    Array.isArray(value) &&
    value.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every(isIndex));
  if (!pairs) return [`${path}: must be a list of [row, column] cells, counted from 0`];
  const keys = (value as [number, number][]).map(([row, column]) => cellKey(row, column));
  return new Set(keys).size === keys.length ? [] : [`${path}: names a cell twice`];
};

/** The cells changed at a step, no more than MAX_FLASH_CELLS of them. */
const flashList: FieldCheck = (path, value) =>
  Array.isArray(value) && value.length > MAX_FLASH_CELLS
    ? [`${path}: must name at most ${MAX_FLASH_CELLS} cells, so that not too many changed cells light up at once`]
    : cellList(path, value);

/** An object whose keys match `key` and whose values are short tags. */
const tagObject =
  (key: RegExp, keyName: string): FieldCheck =>
  (path, value) => {
    if (!isPlainObject(value)) return [`${path}: must be an object of ${keyName}: text`];
    return Object.entries(value).flatMap(([name, text]) => [
      ...(key.test(name) ? [] : [`${path}: "${name}" must be ${keyName}, counted from 0`]),
      ...lineOfText(MAX_TAG, characters)(`${path}.${name}`, text),
    ]);
  };

/** Problems in what a table shows at a step that last until a later step changes them. */
function tableState(state: ActorState): LastingProblem[] {
  const problems: LastingProblem[] = [];
  const { cols, rows, colMark } = state;
  if (cols === undefined) problems.push({ problem: 'is a table without "cols"', fields: ['cols'] });
  if (rows === undefined) problems.push({ problem: 'is a table without "rows"', fields: ['rows'] });
  // A malformed header is reported where it is written; the checks that count columns wait for it.
  if (!headerUsable(cols)) return problems;
  const columns = (cols as unknown[]).length;
  if (Array.isArray(rows)) {
    rows.forEach((row, index) => {
      if (Array.isArray(row) && row.length > columns) {
        problems.push({
          problem: `row ${index} has ${plural(row.length, 'cell')} but the table has ${plural(columns, 'column')}`,
          fields: ['rows', 'cols'],
        });
      }
    });
  }
  if (isPlainObject(colMark)) {
    const outside = Object.keys(colMark).filter((key) => INDEX_KEY.test(key) && Number(key) >= columns);
    if (outside.length > 0) {
      problems.push({
        problem: `colMark ${outside.join(', ')} points past the last column (the table has ${plural(columns, 'column')}, counted from 0)`,
        fields: ['colMark', 'cols'],
      });
    }
  }
  // The table must fit a small phone, and so must each column mark.
  const layout = layoutTable(readTable(state), REFERENCE_WIDTH);
  if (layout.tooWide !== undefined) {
    problems.push({ problem: tooWideProblem(layout.tooWide), fields: ['cols', 'rows'] });
  }
  const marks = tableTextUsable(state) ? layout.unfit.filter(({ kind }) => kind === 'mark') : [];
  for (const mark of marks) {
    problems.push({ problem: unfitProblem(mark), fields: ['colMark', 'cols', 'rows'] });
  }
  return problems;
}

/**
 * Whether every header and cell follows its own rules. A malformed one is read as empty, which
 * narrows its column, so whether a tag or mark fits is not judged until it is put right.
 */
const tableTextUsable = ({ cols, rows }: ActorState) =>
  tableCols('', cols).length === 0 && tableRows('', rows).length === 0;

/**
 * The message for a table that does not fit a 320 px wide phone: its headers and cells shrink to
 * the smallest font before this happens, at any font size setting (tableLayout.ts).
 */
function tooWideProblem({ needed, widest }: { needed: number; widest: TextPlace }): string {
  const what = widest.kind === 'header' ? `the header of ${widest.where}` : widest.where;
  return `is too wide for a 320 px wide phone even at the smallest font (it needs ${needed} px of ${REFERENCE_WIDTH}); its widest text is ${what} ("${widest.text}"): shorten it or use fewer columns`;
}

/** The message for a tag or column mark that does not fit its column. */
function unfitProblem({ kind, where, text }: TextPlace): string {
  const what =
    kind === 'mark' ? `the colMark of ${where}` : where.startsWith('row ') ? `the rowTag of ${where}` : `the cellTag in ${where}`;
  return `has a text that does not fit its column on a 320 px wide phone even at the smallest font: ${what} ("${text}"); shorten it or use fewer columns`;
}

/** Whether `cols` is a usable header, so that the checks that count columns can run. */
const headerUsable = (cols: unknown) =>
  Array.isArray(cols) && cols.length >= 1 && cols.length <= MAX_TABLE_COLUMNS;

/** Problems with the step-only fields of a table: highlights and tags. */
function tableStepState(state: ActorState): string[] {
  const { cols, rows, flash, hl, hlRows, cellTag, rowTag } = state;
  if (!headerUsable(cols)) return [];
  // Rows that are not a list are reported where they are written, and give no count to check by.
  const rowCount = Array.isArray(rows) ? rows.length : Infinity;
  const columns = (cols as unknown[]).length;
  const counted = Array.isArray(rows) ? `${plural(rowCount, 'row')} and ` : '';
  const size = `the table has ${counted}${plural(columns, 'column')}, counted from 0`;
  const problems: string[] = [];
  const keysOf = (list: unknown) =>
    Array.isArray(list) && cellList('', list).length === 0
      ? (list as [number, number][]).map(([row, column]) => cellKey(row, column))
      : [];
  for (const [name, list] of [
    ['flash', flash],
    ['hl', hl],
  ] as const) {
    const outside = keysOf(list).filter((key) => {
      const [row, column] = key.split(',').map(Number);
      return row >= rowCount || column >= columns;
    });
    if (outside.length > 0) problems.push(`${name} [${outside.join('], [')}] points outside the table (${size})`);
  }
  const both = keysOf(flash).filter((key) => keysOf(hl).includes(key));
  if (both.length > 0) {
    problems.push(`cell [${both.join('], [')}] is in both "flash" and "hl"; a changed cell needs only "flash"`);
  }
  if (Array.isArray(hlRows) && indexList('row')('', hlRows).length === 0) {
    const outside = hlRows.filter((row) => row >= rowCount);
    if (outside.length > 0) problems.push(`hlRows ${outside.join(', ')} points past the last row (${size})`);
  }
  if (isPlainObject(cellTag)) {
    const lit = new Set([...keysOf(flash), ...keysOf(hl)]);
    // A list that breaks its own rules is reported where it is written, and does not say which
    // cells are highlighted.
    const listsUsable =
      [flash, hl].every((list) => list === undefined || cellList('', list).length === 0) &&
      (hlRows === undefined || indexList('row')('', hlRows).length === 0);
    for (const key of Object.keys(cellTag)) {
      if (!CELL_KEY.test(key)) continue;
      const [row, column] = key.split(',').map(Number);
      if (row >= rowCount || column >= columns) {
        problems.push(`cellTag "${key}" points outside the table (${size})`);
      } else if (listsUsable && !lit.has(key) && !(Array.isArray(hlRows) && hlRows.includes(row))) {
        problems.push(`cellTag "${key}" is on a cell that is not highlighted; add it to "flash" or "hl"`);
      }
    }
  }
  if (isPlainObject(rowTag)) {
    for (const key of Object.keys(rowTag)) {
      if (!INDEX_KEY.test(key)) continue;
      if (Number(key) >= rowCount) problems.push(`rowTag ${key} points past the last row (${size})`);
      else if (isPlainObject(cellTag) && Object.hasOwn(cellTag, `${key},0`)) {
        problems.push(`row ${key} has both a rowTag and a cellTag in its first cell; use one`);
      }
    }
  }
  // Tags last for one step, so one that does not fit its column is reported with that step.
  const unfit = tableTextUsable(state) ? layoutTable(readTable(state), REFERENCE_WIDTH).unfit : [];
  problems.push(...unfit.filter(({ kind }) => kind === 'tag').map(unfitProblem));
  return problems;
}

const BLOCKS: Partial<Record<BlockType, BlockRules>> = {
  tape: {
    engine: 1,
    fields: {
      items: cellValues,
      cursor: (path, value) =>
        value === null || isIndex(value)
          ? []
          : [`${path}: must be the index of an item, counted from 0, or null for no cursor`],
    },
    state: ({ items, cursor }) => {
      if (items === undefined) return [{ problem: 'is a tape without "items"', fields: ['items'] }];
      if (!Array.isArray(items) || !isIndex(cursor) || cursor < items.length) return [];
      const problem = `cursor ${cursor} points past the last item (the tape has ${plural(items.length, 'item')}, counted from 0)`;
      return [{ problem, fields: ['cursor', 'items'] }];
    },
  },
  memoryGrid: {
    engine: 1,
    fields: {
      slots: (path, value) =>
        isWhole(value) && value >= 1 && value <= MAX_CELLS
          ? []
          : [`${path}: must be a whole number from 1 to ${MAX_CELLS}`],
      cells: cellValues,
      flash: (path, value) =>
        Array.isArray(value) &&
        value.every((index) => isIndex(index)) &&
        new Set(value).size === value.length
          ? []
          : [`${path}: must be a list of different slot indexes, counted from 0`],
    },
    state: ({ slots, cells }) => {
      if (slots === undefined) {
        return [{ problem: 'is a memory grid without "slots"', fields: ['slots'] }];
      }
      if (!isWhole(slots) || !Array.isArray(cells) || cells.length <= slots) return [];
      const problem = `has ${plural(cells.length, 'cell')} but only ${plural(slots, 'slot')}`;
      return [{ problem, fields: ['cells', 'slots'] }];
    },
    stepState: ({ slots, flash }) => {
      if (!isWhole(slots) || !Array.isArray(flash)) return [];
      const outside = flash.filter((index) => isIndex(index) && index >= slots);
      if (outside.length === 0) return [];
      return [
        `flash ${outside.join(', ')} points past the last slot (the grid has ${plural(slots, 'slot')}, counted from 0)`,
      ];
    },
  },
  timeline: {
    engine: 2,
    fields: {
      axis: (path, value) => {
        const problem = axisProblem(value, false);
        return problem === undefined ? [] : [`${path}: ${problem}`];
      },
      slots: (path, value) => (typeof value === 'boolean' ? [] : [`${path}: must be true or false`]),
      lanes: (path, value) => {
        if (!Array.isArray(value) || value.length === 0 || value.length > MAX_LANES) {
          return [`${path}: must be a list of 1 to ${MAX_LANES} lane names`];
        }
        const problems = value.flatMap((name, index) =>
          lineOfText(MAX_LANE_NAME)(`${path}.${index}`, name),
        );
        if (new Set(value).size !== value.length) problems.push(`${path}: two lanes share a name`);
        return problems;
      },
      bars,
      marker: (path, value) => {
        if (!Array.isArray(value) || value.length > MAX_MARKERS || !value.every(isNumber)) {
          return [`${path}: must be a list of at most ${MAX_MARKERS} numbers on the axis`];
        }
        return new Set(value).size === value.length ? [] : [`${path}: two markers share a value`];
      },
      footnote: lineOfText(MAX_FOOTNOTE),
      flash: indexList('bar'),
      hl: indexList('bar'),
    },
    state: timelineState,
    stepState: ({ bars: drawn, flash, hl }) => {
      const count = Array.isArray(drawn) ? drawn.length : 0;
      const problems: string[] = [];
      for (const [name, list] of [
        ['flash', flash],
        ['hl', hl],
      ] as const) {
        // A list that breaks its own rules is reported where it is written.
        if (!Array.isArray(list) || indexList('bar')(name, list).length > 0) continue;
        const outside = list.filter((index) => isIndex(index) && index >= count);
        if (outside.length > 0) {
          problems.push(
            `${name} ${outside.join(', ')} points past the last bar (the timeline has ${plural(count, 'bar')}, counted from 0)`,
          );
        }
      }
      if (Array.isArray(flash) && Array.isArray(hl)) {
        const both = flash.filter((index) => hl.includes(index));
        if (both.length > 0) {
          problems.push(`bar ${both.join(', ')} is in both "flash" and "hl"; a changed bar needs only "flash"`);
        }
      }
      return problems;
    },
  },
  table: {
    engine: 3,
    fields: {
      cols: tableCols,
      rows: tableRows,
      flash: flashList,
      hl: cellList,
      hlRows: indexList('row'),
      cellTag: tagObject(CELL_KEY, '"row,column"'),
      rowTag: tagObject(INDEX_KEY, 'a row number'),
      colMark: tagObject(INDEX_KEY, 'a column number'),
      footnote: lineOfText(MAX_FOOTNOTE, characters),
    },
    state: tableState,
    stepState: tableStepState,
  },
};

/**
 * The lesson engine a scene needs: the highest of its blocks' (plan, section 22). A lesson
 * whose `minEngine` is lower would reach older apps that cannot draw it.
 */
export function engineNeeded(actors: readonly { type: string }[]): { engine: number; type?: string } {
  let needed: { engine: number; type?: string } = { engine: 1 };
  for (const { type } of actors) {
    const engine = rulesFor(type)?.engine ?? 1;
    if (engine > needed.engine) needed = { engine, type };
  }
  return needed;
}

/** The blocks a lesson file can use. */
export const BUILT_BLOCKS = Object.keys(BLOCKS) as BlockType[];

const rulesFor = (type: string): BlockRules | undefined =>
  Object.hasOwn(BLOCKS, type) ? BLOCKS[type as BlockType] : undefined;

/**
 * Every problem in the scene of a lesson (steps written, or computed by a simulator), as
 * "<path>: <message>" or as an unknown field. Changes to an actor that is not in the scene are
 * left to checkLessonSet.
 */
export function checkScene(actors: readonly SceneActor[], steps: readonly SceneStep[]): string[] {
  const problems: string[] = [];
  const types = new Map(actors.map((actor) => [actor.id, actor.type]));
  // An id used twice does not say which actor a step changes or what it shows, so only the
  // actors' own fields are checked for it. checkLessonSet reports the id itself.
  const shared = new Set(
    actors.map((actor) => actor.id).filter((id, index, ids) => ids.indexOf(id) < index),
  );

  const checkField = (rules: BlockRules, path: string, field: string, value: unknown) => {
    if (Object.hasOwn(rules.fields, field)) problems.push(...rules.fields[field](path, value));
    else problems.push(`unknown field "${path}" (check the spelling)`);
  };

  // Every value where the lesson writes it: first in the scene, then in the steps.
  actors.forEach(({ id: _id, type, label: _label, ...fields }, index) => {
    const where = `scene.actors.${index}`;
    const rules = rulesFor(type);
    if (rules === undefined) {
      problems.push(`${where}: block "${type}" is not built yet`);
      return;
    }
    for (const [field, value] of Object.entries(fields)) {
      const path = `${where}.${field}`;
      if (STEP_ONLY_FIELDS.get(type)?.includes(field)) {
        problems.push(`${path}: "${field}" lasts for one step only, so set it in that step`);
      } else {
        checkField(rules, path, field, value);
      }
    }
  });

  steps.forEach((step, index) => {
    for (const [actorId, change] of Object.entries(step.set ?? {})) {
      const type = types.get(actorId);
      if (type === undefined || shared.has(actorId)) continue;
      const where = `steps.${index}.set.${actorId}`;
      if (!isPlainObject(change)) {
        problems.push(`${where}: must be an object with the fields to change`);
        continue;
      }
      const rules = rulesFor(type);
      // A block that is not built is reported once, on its actor.
      if (rules === undefined) continue;
      for (const [field, value] of Object.entries(change)) {
        const path = `${where}.${field}`;
        if (field === 'id' || field === 'type') {
          problems.push(`${path}: a step cannot change an actor's ${field}`);
        } else if (field === 'label') {
          problems.push(...label(path, value));
        } else {
          checkField(rules, path, field, value);
        }
      }
    }
  });

  // What the learner sees: each actor's state at every step. A problem that lasts is reported
  // at the first step of every unbroken run of steps that shows it, and at every step whose own
  // changes write a field behind it, so that one run finds every place to fix. A highlight exists
  // only at the step that sets it, so its problems are reported at every step that shows them.
  const previous = new Map<string, readonly string[]>();
  steps.forEach((step, index) => {
    const scene = sceneAt(actors, steps, index);
    for (const { id, type } of actors) {
      const rules = rulesFor(type);
      if (rules === undefined || shared.has(id)) continue;
      const change = step.set?.[id];
      const writes = (field: string) => isPlainObject(change) && Object.hasOwn(change, field);
      const lasting = rules.state(scene[id]);
      const due = lasting
        .filter(({ problem, fields }) => !previous.get(id)?.includes(problem) || fields.some(writes))
        .map(({ problem }) => problem);
      previous.set(
        id,
        lasting.map(({ problem }) => problem),
      );
      for (const problem of [...due, ...(rules.stepState?.(scene[id]) ?? [])]) {
        problems.push(`steps.${index}: "${id}" ${problem}`);
      }
    }
  });

  return problems;
}
