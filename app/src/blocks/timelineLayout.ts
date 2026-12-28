/**
 * Block 3, Timeline (plan, section 10): what a timeline shows and where each part goes. Pure
 * functions with no drawing code, so the app (Timeline.tsx) and the content build
 * (schema/block-fields.ts) work out the same layout.
 *
 * State: `axis` [first, last] (the numbers at the two ends), `slots` (true when the axis counts
 * numbered columns, such as clock cycles; otherwise it is a scale), `lanes` (row names, top to
 * bottom), `bars` ({ lane, start, end, text, style? }), `marker` (axis values with a line),
 * `footnote` (one line under the chart), `flash` (bars added or changed at this step), `hl`
 * (bars pointed at without a change) and `label`. On a scale a bar runs from `start` to `end`;
 * with `slots` it fills the columns `start` to `end`, so a one-column bar has start = end.
 */
import { CHARACTER_WIDTH, EDGE, MAX_CELLS, MIN_FONT_SIZE, TEXT_PADDING } from './layout.ts';

export const MAX_LANES = 8;
export const MAX_LANE_NAME = 12;
/** A timeline draws at most this many bars, as other blocks draw at most MAX_CELLS cells. */
export const MAX_BARS = MAX_CELLS;
export const MAX_BAR_TEXT = 16;
export const MAX_MARKERS = 3;
/** A footnote has no line breaks, but it may wrap on a narrow screen. */
export const MAX_FOOTNOTE = 100;
/** The most numbered columns an axis with `slots` can have. */
export const MAX_COLUMNS = MAX_CELLS;
export const BAR_STYLES = ['dashed', 'faint', 'strong'] as const;
/**
 * The width the content build checks text against: a 320 px phone less the lesson screen's
 * 16 px padding on each side. A wider screen only gives bars more room.
 */
export const REFERENCE_WIDTH = 288;

/** Sizes before the phone's font scale, in density-independent pixels. */
const LANE_FONT = 13;
const BAR_FONT = 13;
const TICK_FONT = 11;
const BAR_HEIGHT = 26;
const LANE_GAP = 6;
/** Room between the lane names and the chart. */
const NAME_GAP = 8;
/** The lane names take at most this share of the width; longer names get a smaller font. */
const NAME_SHARE = 0.35;
/** The height of one line of a two-line bar text, as a share of the font size. */
export const LINE_HEIGHT = 1.15;
/** Room above the lanes for the caps of the marker lines on a scale. */
export const MARKER_ROOM = 8;

export type BarStyle = (typeof BAR_STYLES)[number];

export type TimelineBar = {
  /** Its place in the lesson's `bars`, which `flash` and `hl` count in. */
  index: number;
  lane: number;
  start: number;
  end: number;
  text: string;
  style?: BarStyle;
};

export type TimelineData = {
  label?: string;
  first: number;
  last: number;
  slots: boolean;
  lanes: string[];
  bars: TimelineBar[];
  markers: number[];
  footnote?: string;
  flash: ReadonlySet<number>;
  hl: ReadonlySet<number>;
};

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '';

const indexes = (value: unknown, count: number): Set<number> =>
  new Set(
    (Array.isArray(value) ? value : []).filter(
      (index): index is number => Number.isInteger(index) && index >= 0 && index < count,
    ),
  );

/** Whether `axis` is usable: two numbers, the first smaller, and whole with `slots`. */
export function axisProblem(axis: unknown, slots: boolean): string | undefined {
  if (!Array.isArray(axis) || axis.length !== 2 || !axis.every(isNumber) || axis[0] >= axis[1]) {
    return 'must be [first, last], two numbers with the first smaller';
  }
  if (!slots) return undefined;
  if (!axis.every(Number.isInteger)) return 'must be whole numbers when "slots" is true';
  if (axis[1] - axis[0] + 1 > MAX_COLUMNS) {
    return `counts more than ${MAX_COLUMNS} columns when "slots" is true`;
  }
  return undefined;
}

/** What is wrong with a bar's place on the axis, if anything. */
export function spanProblem(
  start: number,
  end: number,
  first: number,
  last: number,
  slots: boolean,
): string | undefined {
  if (start < first || end > last) return `runs outside the axis (${first} to ${last})`;
  if (slots) {
    if (!Number.isInteger(start) || !Number.isInteger(end)) {
      return 'must start and end on whole numbers when "slots" is true';
    }
    if (start > end) return 'must not end before it starts';
  } else if (start >= end) {
    return 'must end after it starts';
  }
  return undefined;
}

/**
 * The timeline in a state, keeping only what can be drawn: bars in a known lane and inside the
 * axis, at most MAX_LANES lanes, MAX_BARS bars and MAX_MARKERS markers. The app ignores the rest,
 * so an older app still shows a newer lesson; the content build rejects it.
 */
export function readTimeline(state: Readonly<Record<string, unknown>>): TimelineData {
  const slots = state.slots === true;
  const lanes = (Array.isArray(state.lanes) ? state.lanes : [])
    .slice(0, MAX_LANES)
    .map((lane) => (isText(lane) ? lane : ''));
  const raw: unknown[] = Array.isArray(state.bars) ? state.bars.slice(0, MAX_BARS) : [];

  let first = 0;
  let last = 1;
  if (axisProblem(state.axis, slots) === undefined) {
    [first, last] = state.axis as [number, number];
  }

  const bars: TimelineBar[] = [];
  raw.forEach((bar, index) => {
    if (typeof bar !== 'object' || bar === null) return;
    const { lane, start, end, text, style } = bar as Record<string, unknown>;
    const laneIndex = typeof lane === 'string' && lane !== '' ? lanes.indexOf(lane) : -1;
    if (laneIndex < 0 || !isNumber(start) || !isNumber(end)) return;
    if (spanProblem(start, end, first, last, slots) !== undefined) return;
    bars.push({
      index,
      lane: laneIndex,
      start,
      end,
      text: typeof text === 'string' ? text : '',
      ...(BAR_STYLES.includes(style as BarStyle) ? { style: style as BarStyle } : {}),
    });
  });

  const markers = (Array.isArray(state.marker) ? state.marker : [])
    .filter(
      (value): value is number =>
        isNumber(value) && value >= first && value <= last && (!slots || Number.isInteger(value)),
    )
    .slice(0, MAX_MARKERS);

  return {
    label: isText(state.label) ? state.label : undefined,
    first,
    last,
    slots,
    lanes,
    bars,
    markers,
    footnote: isText(state.footnote) ? state.footnote : undefined,
    flash: indexes(state.flash, raw.length),
    hl: indexes(state.hl, raw.length),
  };
}

/** Estimated width of a text, as nothing is measured (layout.ts). */
const textWidth = (text: string, fontSize: number) => text.length * CHARACTER_WIDTH * fontSize;

export type PlacedBar = TimelineBar & {
  x: number;
  y: number;
  width: number;
  height: number;
  /**
   * Where its text goes: inside the bar, on one line or two, or above it when the bar is too
   * narrow. `textY` is the baseline of the first line, `lineHeight` the step to the second.
   */
  textInside: boolean;
  lines: string[];
  textX: number;
  textY: number;
  lineHeight: number;
  fontSize: number;
};

export type TimelineLayout = {
  width: number;
  height: number;
  laneFont: number;
  tickFont: number;
  /** Where the chart starts and ends, right of the lane names. */
  left: number;
  right: number;
  lanes: { name: string; nameY: number; top: number; bottom: number }[];
  bars: PlacedBar[];
  ticks: { x: number; text: string }[];
  /**
   * On a scale `x` is where the marker line is and `width` is 0; with `slots`, `x` and `width`
   * are the marked column. `segments` are the stretches [from y, to y] of the line at `x` (the
   * column's left side), and `farSegments` those of the column's right side; both are broken
   * where they would cross a bar's text.
   */
  markers: {
    value: number;
    x: number;
    width: number;
    segments: [number, number][];
    farSegments: [number, number][];
  }[];
  /** Where a marked column's top and bottom edges are: outside the lanes and their texts. */
  columnTop: number;
  columnBottom: number;
  /** The line the tick numbers hang from. */
  axisY: number;
  /** Bar texts above their bars that run into one another, by bar index. */
  clashes: [number, number][];
};

/**
 * A text split in two at the space nearest its middle (the earlier one of two as near), or
 * undefined when it has no space to split at.
 */
export function splitText(text: string): [string, string] | undefined {
  const spaces = [...text.trim().matchAll(/ /g)].map((match) => match.index);
  if (spaces.length === 0) return undefined;
  const trimmed = text.trim();
  const middle = (trimmed.length - 1) / 2;
  const at = spaces.reduce((best, space) =>
    Math.abs(space - middle) < Math.abs(best - middle) ? space : best,
  );
  return [trimmed.slice(0, at).trimEnd(), trimmed.slice(at + 1).trimStart()];
}

/** The largest font, up to `most`, at which `length` characters fit in `room`. */
export const fittingFont = (length: number, room: number, most: number) =>
  length === 0 ? most : Math.min(most, Math.floor(room / (CHARACTER_WIDTH * length)));

/**
 * How a bar's text goes inside a bar: on one line, at a smaller size if need be, else on two
 * lines when it has a space; undefined when neither fits, so the text goes above the bar.
 */
function textInBar(text: string, room: number, barFont: number, barHeight: number) {
  const oneLine = fittingFont(text.length, room, barFont);
  if (oneLine >= MIN_FONT_SIZE) return { lines: [text], fontSize: oneLine };
  const lines = splitText(text);
  if (lines === undefined) return undefined;
  const tallest = Math.min(barFont, Math.floor(barHeight / (2 * LINE_HEIGHT)));
  const fontSize = fittingFont(Math.max(...lines.map((line) => line.length)), room, tallest);
  return fontSize >= MIN_FONT_SIZE ? { lines, fontSize } : undefined;
}

export function layoutTimeline(
  timeline: TimelineData,
  availableWidth: number,
  fontScale = 1,
): TimelineLayout {
  const scale = Math.max(1, fontScale);
  const barFont = Math.round(BAR_FONT * scale);
  const tickFont = Math.round(TICK_FONT * scale);
  const barHeight = Math.round(BAR_HEIGHT * scale);
  const width = Math.max(availableWidth, 2 * EDGE + 1);
  const { first, last, slots } = timeline;

  // All lane names share one font, small enough for the longest to stay left of the chart.
  const longest = Math.max(0, ...timeline.lanes.map((name) => name.length));
  const laneFont = Math.max(
    MIN_FONT_SIZE,
    fittingFont(longest, width * NAME_SHARE, Math.round(LANE_FONT * scale)),
  );
  const left = EDGE + longest * CHARACTER_WIDTH * laneFont + NAME_GAP;
  // Room for half of the last tick number, so it is not cut off at the right edge.
  const right = Math.max(left + 1, width - EDGE - tickFont);
  const columns = last - first + 1;
  const columnWidth = (right - left) / columns;
  const xOf = (value: number) =>
    slots
      ? left + (value - first) * columnWidth
      : left + ((value - first) / (last - first)) * (right - left);
  const spanOf = (bar: TimelineBar) =>
    slots
      ? { x: xOf(bar.start), width: (bar.end - bar.start + 1) * columnWidth }
      : { x: xOf(bar.start), width: xOf(bar.end) - xOf(bar.start) };

  // A bar's text is inside it when it fits there; otherwise above it.
  const texts = timeline.bars.map((bar) =>
    textInBar(bar.text, spanOf(bar).width - 2 * TEXT_PADDING, barFont, barHeight),
  );
  const above = texts.some((text) => text === undefined) ? tickFont + 4 : 0;
  const laneHeight = above + barHeight;
  const markerRoom = !slots && timeline.markers.length > 0 ? MARKER_ROOM : 0;

  const lanes = timeline.lanes.map((name, index) => {
    const top = EDGE + markerRoom + index * (laneHeight + LANE_GAP) + above;
    return { name, top, bottom: top + barHeight, nameY: top + barHeight / 2 + laneFont * 0.35 };
  });
  const lanesBottom =
    lanes.length > 0 ? lanes[lanes.length - 1].bottom : EDGE + markerRoom + laneHeight;
  const axisY = lanesBottom + LANE_GAP;

  /** The bars, with the texts that do not fit inside them drawn above at `aboveFont`. */
  const placeBars = (aboveFont: number): PlacedBar[] =>
    timeline.bars.map((bar, position) => {
      const { x, width: barWidth } = spanOf(bar);
      const inside = texts[position];
      const lines = inside?.lines ?? [bar.text];
      const fontSize = inside?.fontSize ?? aboveFont;
      const lineHeight = Math.round(fontSize * LINE_HEIGHT);
      const lane = lanes[bar.lane];
      const centre = x + barWidth / 2;
      const half = textWidth(bar.text, fontSize) / 2;
      return {
        ...bar,
        x,
        y: lane.top,
        width: barWidth,
        height: barHeight,
        textInside: inside !== undefined,
        lines,
        lineHeight,
        fontSize,
        // A text above its bar is kept inside the drawing.
        textX: inside ? centre : Math.min(Math.max(centre, EDGE + half), width - EDGE - half),
        textY: inside
          ? lane.top + barHeight / 2 - ((lines.length - 1) * lineHeight) / 2 + fontSize * 0.35
          : lane.top - 4,
      };
    });

  // Texts above their bars must not run into one another in the same lane: they get a smaller
  // font, down to the smallest, until they do not.
  let aboveFont = tickFont;
  let bars = placeBars(aboveFont);
  let clashes = clashesAbove(bars);
  while (clashes.length > 0 && aboveFont > MIN_FONT_SIZE) {
    aboveFont -= 1;
    bars = placeBars(aboveFont);
    clashes = clashesAbove(bars);
  }

  // Above the row for texts over the first lane, with the whole 2 px line inside the drawing.
  const columnTop = 1;
  const columnBottom = axisY - 2;

  return {
    width,
    height: axisY + tickFont + 6 + EDGE,
    laneFont,
    tickFont,
    left,
    right,
    lanes,
    bars,
    ticks: placeTicks(timeline, xOf, columnWidth, tickFont, width),
    markers: timeline.markers.map((value) => {
      const x = xOf(value);
      const column = slots ? columnWidth : 0;
      const [top, bottom] = slots ? [columnTop, columnBottom] : [EDGE, axisY];
      return {
        value,
        x,
        width: column,
        segments: lineAround(x, bars, top, bottom),
        farSegments: slots ? lineAround(x + column, bars, top, bottom) : [],
      };
    }),
    columnTop,
    columnBottom,
    axisY,
    clashes,
  };
}

/** The pairs of texts above their bars that run into one another, by bar index. */
function clashesAbove(bars: PlacedBar[]): [number, number][] {
  const clashes: [number, number][] = [];
  const outside = bars.filter((bar) => !bar.textInside);
  outside.forEach((a, i) => {
    for (const b of outside.slice(i + 1)) {
      if (a.lane !== b.lane) continue;
      const gap = Math.abs(a.textX - b.textX);
      const need = (textWidth(a.text, a.fontSize) + textWidth(b.text, b.fontSize)) / 2 + 2;
      if (gap < need) clashes.push([a.index, b.index]);
    }
  });
  return clashes;
}

/** Room kept between a marker line and a text. */
const TEXT_CLEARANCE = 2;

/**
 * The stretches of a line at `x`, from `top` to `bottom`, that cross no bar text. A text's box is
 * estimated as its width is (layout.ts): letters reach 0.8 of the font size above the baseline
 * and 0.2 below it.
 */
function lineAround(x: number, bars: PlacedBar[], top: number, bottom: number) {
  const covered = bars
    .filter((bar) => {
      const half = Math.max(...bar.lines.map((line) => textWidth(line, bar.fontSize))) / 2;
      return bar.text !== '' && Math.abs(x - bar.textX) < half + TEXT_CLEARANCE;
    })
    .map((bar) => [
      bar.textY - 0.8 * bar.fontSize - TEXT_CLEARANCE,
      bar.textY + (bar.lines.length - 1) * bar.lineHeight + 0.2 * bar.fontSize + TEXT_CLEARANCE,
    ])
    .sort((a, b) => a[0] - b[0]);

  const segments: [number, number][] = [];
  let from = top;
  for (const [start, end] of covered) {
    if (start > from) segments.push([from, Math.min(start, bottom)]);
    from = Math.max(from, end);
  }
  if (bottom > from) segments.push([from, bottom]);
  return segments;
}

/** A number as a tick shows it: at most 3 decimals, so 0.1 + 0.2 shows as "0.3". */
export const tickText = (value: number) => String(Number(value.toFixed(3)));

/**
 * The tick numbers. With `slots`, every column is numbered under its middle, or every second,
 * third, ... column when they would run into one another; the first and last columns are always
 * numbered. On a scale, the two ends, every bar's start and end and the markers are numbered, as
 * textbook charts do; a number that would run into one already placed is left out, the ends first
 * and the bars' starts and ends next taking the room.
 */
function placeTicks(
  timeline: TimelineData,
  xOf: (value: number) => number,
  columnWidth: number,
  tickFont: number,
  width: number,
) {
  const { first, last } = timeline;
  const box = (text: string) => textWidth(text, tickFont) + 4;
  const inside = (x: number, text: string) => {
    const half = box(text) / 2;
    return Math.min(Math.max(x, EDGE + half), width - EDGE - half);
  };

  if (timeline.slots) {
    const widest = Math.max(box(tickText(first)), box(tickText(last)));
    const every = Math.max(1, Math.ceil(widest / columnWidth));
    const values: number[] = [];
    for (let value = first; value <= last; value += every) values.push(value);
    const previous = values[values.length - 1];
    if (previous !== last) {
      // The last column's number takes the place of one it would run into.
      const room = (box(tickText(previous)) + box(tickText(last))) / 2;
      if (values.length > 1 && (last - previous) * columnWidth < room) values.pop();
      values.push(last);
    }
    return values.map((value) => ({ x: xOf(value) + columnWidth / 2, text: tickText(value) }));
  }

  const wanted = [
    first,
    last,
    ...timeline.bars.flatMap((bar) => [bar.start, bar.end]).sort((a, b) => a - b),
    ...timeline.markers,
  ];
  const placed: { x: number; text: string; value: number }[] = [];
  for (const value of wanted) {
    if (placed.some((tick) => tick.value === value)) continue;
    const text = tickText(value);
    const x = inside(xOf(value), text);
    const clear = placed.every(
      (tick) => Math.abs(tick.x - x) >= (box(tick.text) + box(text)) / 2,
    );
    if (clear) placed.push({ x, text, value });
  }
  return placed.sort((a, b) => a.value - b.value).map(({ x, text }) => ({ x, text }));
}

/** A bar's place as a screen reader says it: "6 to 9", or "3" for one column. */
export const spokenSpan = (bar: TimelineBar, slots: boolean) =>
  slots && bar.start === bar.end ? String(bar.start) : `${bar.start} to ${bar.end}`;
