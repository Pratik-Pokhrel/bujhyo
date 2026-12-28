import { CHARACTER_WIDTH, EDGE, MIN_FONT_SIZE } from '../layout';
import {
  axisProblem,
  layoutTimeline,
  MARKER_ROOM,
  MAX_BARS,
  MAX_LANES,
  MAX_MARKERS,
  readTimeline,
  REFERENCE_WIDTH,
  spanProblem,
  spokenSpan,
  tickText,
} from '../timelineLayout';

/** A CPU chart from first come, first served: P1 0-6, P2 6-9, P3 9-17. */
const cpu = {
  label: 'CPU over time',
  axis: [0, 17],
  lanes: ['CPU'],
  bars: [
    { lane: 'CPU', start: 0, end: 6, text: 'P1' },
    { lane: 'CPU', start: 6, end: 9, text: 'P2' },
    { lane: 'CPU', start: 9, end: 17, text: 'P3' },
  ],
};

/** A pipeline chart: one lane per instruction, one numbered column per clock cycle. */
const pipeline = {
  axis: [1, 6],
  slots: true,
  lanes: ['I1', 'I2'],
  bars: [
    { lane: 'I1', start: 1, end: 1, text: 'IF' },
    { lane: 'I2', start: 2, end: 2, text: 'IF' },
    { lane: 'I2', start: 3, end: 4, text: 'stall', style: 'dashed' },
  ],
};

describe('axisProblem and spanProblem', () => {
  test('accept an axis of two numbers, the first smaller', () => {
    expect(axisProblem([0, 17], false)).toBeUndefined();
    expect(axisProblem([-2.5, 0.5], false)).toBeUndefined();
    for (const axis of [[3, 3], [5, 1], [0], [0, 1, 2], ['0', 1], [0, Infinity], undefined]) {
      expect(axisProblem(axis, false)).toBe('must be [first, last], two numbers with the first smaller');
    }
  });

  test('need whole numbers and at most 32 columns when the axis counts slots', () => {
    expect(axisProblem([1, 32], true)).toBeUndefined();
    expect(axisProblem([1, 33], true)).toBe('counts more than 32 columns when "slots" is true');
    expect(axisProblem([0.5, 3], true)).toBe('must be whole numbers when "slots" is true');
  });

  test('need a bar inside the axis, ending after it starts on a scale', () => {
    expect(spanProblem(0, 6, 0, 17, false)).toBeUndefined();
    expect(spanProblem(6, 6, 0, 17, false)).toBe('must end after it starts');
    expect(spanProblem(-1, 6, 0, 17, false)).toBe('runs outside the axis (0 to 17)');
    expect(spanProblem(10, 18, 0, 17, false)).toBe('runs outside the axis (0 to 17)');
  });

  test('let a bar fill one column when the axis counts slots', () => {
    expect(spanProblem(3, 3, 1, 6, true)).toBeUndefined();
    expect(spanProblem(4, 3, 1, 6, true)).toBe('must not end before it starts');
    expect(spanProblem(2.5, 3, 1, 6, true)).toBe('must start and end on whole numbers when "slots" is true');
  });
});

describe('readTimeline', () => {
  test('reads a whole chart, numbering bars by their place in the lesson', () => {
    const timeline = readTimeline({ ...cpu, flash: [2], hl: [0], marker: [9], footnote: 'Ties: P1 first.' });
    expect(timeline).toMatchObject({ label: 'CPU over time', first: 0, last: 17, slots: false });
    expect(timeline.bars.map((bar) => [bar.index, bar.lane, bar.text])).toEqual([
      [0, 0, 'P1'],
      [1, 0, 'P2'],
      [2, 0, 'P3'],
    ]);
    expect(timeline.flash).toEqual(new Set([2]));
    expect(timeline.hl).toEqual(new Set([0]));
    expect(timeline.markers).toEqual([9]);
    expect(timeline.footnote).toBe('Ties: P1 first.');
  });

  test('leaves out bars it cannot place, keeping the others numbered as in the lesson', () => {
    const bars = [
      { lane: 'GPU', start: 0, end: 2, text: 'no lane' },
      { lane: 'CPU', start: 5, end: 3, text: 'backwards' },
      { lane: 'CPU', start: 15, end: 20, text: 'outside' },
      'not a bar',
      { lane: 'CPU', start: 2, end: 4, text: 'kept', style: 'glowing' },
    ];
    const timeline = readTimeline({ ...cpu, bars });
    expect(timeline.bars).toEqual([{ index: 4, lane: 0, start: 2, end: 4, text: 'kept' }]);
  });

  test('ignores highlights, markers and styles it cannot use', () => {
    const timeline = readTimeline({ ...cpu, flash: [3, -1, 1.5, '0', 1], hl: 'all', marker: [20, 4] });
    expect(timeline.flash).toEqual(new Set([1]));
    expect(timeline.hl).toEqual(new Set());
    expect(timeline.markers).toEqual([4]);
  });

  test('falls back to an axis of 0 to 1 when the axis is unusable', () => {
    const timeline = readTimeline({ lanes: ['CPU'], axis: [4, 2], bars: [{ lane: 'CPU', start: 0, end: 1, text: 'P1' }] });
    expect([timeline.first, timeline.last]).toEqual([0, 1]);
    expect(timeline.bars).toHaveLength(1);
  });

  test('reads no more lanes, bars and markers than it can draw', () => {
    const lanes = Array.from({ length: 12 }, (_, index) => `L${index}`);
    const bars = Array.from({ length: 40 }, () => ({ lane: 'L0', start: 0, end: 1, text: 'x' }));
    const timeline = readTimeline({ axis: [0, 1], lanes, bars, marker: [0, 0.2, 0.4, 0.6, 1] });
    expect(timeline.lanes).toHaveLength(MAX_LANES);
    expect(timeline.bars).toHaveLength(MAX_BARS);
    expect(timeline.markers).toHaveLength(MAX_MARKERS);
  });
});

describe('layoutTimeline', () => {
  test('places bars along the axis in proportion, right of the lane names', () => {
    const layout = layoutTimeline(readTimeline(cpu), 300);
    const [p1, p2, p3] = layout.bars;
    expect(p1.x).toBe(layout.left);
    expect(p3.x + p3.width).toBeCloseTo(layout.right);
    expect(p2.x).toBeCloseTo(p1.x + p1.width);
    expect(p1.width / p2.width).toBeCloseTo(6 / 3);
    expect(layout.right).toBeLessThan(300 - EDGE);
  });

  test('puts a short text inside its bar', () => {
    const layout = layoutTimeline(readTimeline(cpu), 300);
    for (const bar of layout.bars) {
      expect(bar.textInside).toBe(true);
      expect(bar.textX).toBeCloseTo(bar.x + bar.width / 2);
    }
  });

  test('puts a text above its bar when the bar is too narrow, and makes room for it', () => {
    const narrow = { ...cpu, bars: [...cpu.bars, { lane: 'CPU', start: 16, end: 17, text: 'P4, done' }] };
    const roomy = layoutTimeline(readTimeline(cpu), 300);
    const layout = layoutTimeline(readTimeline(narrow), 300);
    const p4 = layout.bars[3];
    expect(p4.textInside).toBe(false);
    expect(p4.textY).toBeLessThan(p4.y);
    expect(layout.lanes[0].top).toBeGreaterThan(roomy.lanes[0].top);
    expect(layout.clashes).toEqual([]);
  });

  test('reports texts above their bars that run into each other in one lane', () => {
    const crowded = {
      ...cpu,
      bars: [
        { lane: 'CPU', start: 9, end: 10, text: 'P3, done' },
        { lane: 'CPU', start: 10, end: 11, text: 'P4, done' },
      ],
    };
    expect(layoutTimeline(readTimeline(crowded), 300).clashes).toEqual([[0, 1]]);
  });

  test('fills whole columns when the axis counts slots', () => {
    const layout = layoutTimeline(readTimeline(pipeline), 300);
    const column = (layout.right - layout.left) / 6;
    const [first, second, stall] = layout.bars;
    expect(first.x).toBeCloseTo(layout.left);
    expect(first.width).toBeCloseTo(column);
    expect(second.x).toBeCloseTo(layout.left + column);
    expect(stall.width).toBeCloseTo(2 * column);
    expect(stall.y).toBe(layout.lanes[1].top);
  });

  test('numbers every column when the axis counts slots and the numbers fit', () => {
    const layout = layoutTimeline(readTimeline(pipeline), 300);
    expect(layout.ticks.map((tick) => tick.text)).toEqual(['1', '2', '3', '4', '5', '6']);
  });

  test.each([
    [1, 16],
    [1, 32],
    [0, 19],
  ])('numbers the first and last column of %i to %i, thinning those that would collide', (first, last) => {
    const many = { ...pipeline, axis: [first, last], bars: [] };
    const layout = layoutTimeline(readTimeline(many), 288);
    const ticks = layout.ticks.map((tick) => Number(tick.text));
    expect(ticks[0]).toBe(first);
    expect(ticks.at(-1)).toBe(last);
    expect(ticks.length).toBeLessThan(last - first + 1);
    // No number runs into the one before it.
    layout.ticks.slice(1).forEach((tick, index) => {
      const previous = layout.ticks[index];
      const room = ((tick.text.length + previous.text.length) * CHARACTER_WIDTH * layout.tickFont) / 2 + 4;
      expect(tick.x - previous.x).toBeGreaterThanOrEqual(room - 0.001);
    });
  });

  test('takes its width from a 320 px phone less the screen padding', () => {
    expect(REFERENCE_WIDTH).toBe(320 - 2 * 16);
  });

  test('breaks a text into two lines inside a bar before putting it above', () => {
    const narrow = { ...cpu, bars: [{ lane: 'CPU', start: 0, end: 3, text: 'P3, done' }] };
    const layout = layoutTimeline(readTimeline(narrow), REFERENCE_WIDTH);
    const [bar] = layout.bars;
    expect(bar.textInside).toBe(true);
    expect(bar.lines).toEqual(['P3,', 'done']);
    expect(bar.fontSize).toBeGreaterThanOrEqual(MIN_FONT_SIZE);
    for (const line of bar.lines) {
      expect(line.length * CHARACTER_WIDTH * bar.fontSize).toBeLessThanOrEqual(bar.width - 8);
    }
    // Both lines are inside the bar: letters reach about 0.75 of the font size above the
    // baseline and 0.2 below it.
    expect(bar.textY - 0.75 * bar.fontSize).toBeGreaterThanOrEqual(bar.y);
    expect(bar.textY + bar.lineHeight + 0.2 * bar.fontSize).toBeLessThanOrEqual(bar.y + bar.height);
  });

  test('splits at the space nearest the middle, and keeps one line when that fits', () => {
    const bars = [{ lane: 'CPU', start: 0, end: 5, text: 'write 39, unlock' }];
    const split = layoutTimeline(readTimeline({ ...cpu, bars }), REFERENCE_WIDTH).bars[0];
    expect(split.lines).toEqual(['write 39,', 'unlock']);
    const wide = [{ lane: 'CPU', start: 0, end: 17, text: 'write 39, unlock' }];
    expect(layoutTimeline(readTimeline({ ...cpu, bars: wide }), REFERENCE_WIDTH).bars[0].lines).toEqual([
      'write 39, unlock',
    ]);
  });

  test.each([1, 1.3, 1.5, 2])('keeps a long lane name out of the chart at font scale %f', (fontScale) => {
    const named = { ...cpu, lanes: ['Waiting room'], bars: [] };
    const layout = layoutTimeline(readTimeline(named), REFERENCE_WIDTH, fontScale);
    expect(layout.laneFont).toBeGreaterThanOrEqual(MIN_FONT_SIZE);
    expect(EDGE + 12 * CHARACTER_WIDTH * layout.laneFont).toBeLessThan(layout.left);
    expect(layout.left).toBeLessThan(REFERENCE_WIDTH / 2);
  });

  test('shrinks texts above bars at a larger font size until they stop clashing', () => {
    const near = {
      ...cpu,
      bars: [
        { lane: 'CPU', start: 5, end: 6, text: 'done 1' },
        { lane: 'CPU', start: 9, end: 10, text: 'done 2' },
      ],
    };
    const layout = layoutTimeline(readTimeline(near), REFERENCE_WIDTH, 2);
    expect(layout.bars.every((bar) => !bar.textInside)).toBe(true);
    expect(layout.bars[0].fontSize).toBeLessThan(layout.tickFont);
    expect(layout.bars[0].fontSize).toBeGreaterThanOrEqual(MIN_FONT_SIZE);
    expect(layout.clashes).toEqual([]);
  });

  test('keeps room above the lanes for marker caps only when there are markers on a scale', () => {
    const plain = layoutTimeline(readTimeline(cpu), 300);
    const marked = layoutTimeline(readTimeline({ ...cpu, marker: [6] }), 300);
    expect(marked.lanes[0].top).toBe(plain.lanes[0].top + MARKER_ROOM);
    const slotted = layoutTimeline(readTimeline({ ...pipeline, marker: [2] }), 300);
    expect(slotted.lanes[0].top).toBe(layoutTimeline(readTimeline(pipeline), 300).lanes[0].top);
  });

  test('marks the whole column with slots, and leaves out a marker between columns', () => {
    const layout = layoutTimeline(readTimeline({ ...pipeline, marker: [2, 2.5] }), 300);
    const column = (layout.right - layout.left) / 6;
    expect(layout.markers).toHaveLength(1);
    expect(layout.markers[0].x).toBeCloseTo(layout.left + column);
    expect(layout.markers[0].width).toBeCloseTo(column);
  });

  test('writes tick numbers with at most 3 decimals and no float noise', () => {
    expect(tickText(0.1 + 0.2)).toBe('0.3');
    expect(tickText(1 / 3)).toBe('0.333');
    expect(tickText(17)).toBe('17');
  });

  test('numbers the ends and every bar boundary of a scale, leaving out numbers that would collide', () => {
    expect(layoutTimeline(readTimeline(cpu), 300).ticks.map((tick) => tick.text)).toEqual([
      '0',
      '6',
      '9',
      '17',
    ]);
    const tight = { ...cpu, bars: [{ lane: 'CPU', start: 0, end: 16.8, text: 'P1' }] };
    const ticks = layoutTimeline(readTimeline(tight), 300).ticks.map((tick) => tick.text);
    expect(ticks).toEqual(['0', '17']);
  });

  test('gives a bar boundary its number before a marker', () => {
    // 9.4 is too close to 9 for both numbers: the bar's wins.
    const layout = layoutTimeline(readTimeline({ ...cpu, marker: [9.4] }), 300);
    expect(layout.ticks.map((tick) => tick.text)).toEqual(['0', '6', '9', '17']);
    expect(layout.markers).toMatchObject([{ value: 9.4, width: 0 }]);
  });

  test('keeps the numbers of bars at 60 and 135 when markers sit at 75 and 150', () => {
    const times = {
      axis: [0, 300],
      lanes: ['CPU'],
      bars: [
        { lane: 'CPU', start: 0, end: 60, text: 'a' },
        { lane: 'CPU', start: 60, end: 135, text: 'b' },
        { lane: 'CPU', start: 135, end: 300, text: 'c' },
      ],
      marker: [75, 150],
    };
    const ticks = layoutTimeline(readTimeline(times), 300).ticks.map((tick) => tick.text);
    expect(ticks).toEqual(['0', '60', '135', '300']);
  });

  /** Whether a marker's upright lines cross the estimated box of any line of any bar's text. */
  const crossesText = (layout: ReturnType<typeof layoutTimeline>) =>
    layout.markers.some((marker) =>
      [
        { x: marker.x, segments: marker.segments },
        { x: marker.x + marker.width, segments: marker.farSegments },
      ].some((line_) => layout.bars.some((bar) =>
        bar.lines.some((line, row) => {
          const baseline = bar.textY + row * bar.lineHeight;
          const half = (line.length * CHARACTER_WIDTH * bar.fontSize) / 2;
          return (
            Math.abs(line_.x - bar.textX) < half &&
            line_.segments.some(
              ([from, to]) => from < baseline && to > baseline - 0.75 * bar.fontSize,
            )
          );
        }),
      )),
    );

  /** Whether a marked column's top or bottom edge, 2 px thick, crosses any bar's text. */
  const edgesCrossText = (layout: ReturnType<typeof layoutTimeline>) =>
    [layout.columnTop, layout.columnBottom].some((y) =>
      layout.bars.some((bar) =>
        bar.lines.some((_, row) => {
          const baseline = bar.textY + row * bar.lineHeight;
          return y + 1 > baseline - 0.75 * bar.fontSize && y - 1 < baseline + 0.2 * bar.fontSize;
        }),
      ),
    );

  const fiveCycles = { axis: [1, 7], slots: true, lanes: ['I1', 'I2'] };

  test.each([3, 4])('breaks the side of marked column %i around the text of a wide bar', (column) => {
    const stall = {
      ...fiveCycles,
      bars: [{ lane: 'I2', start: 3, end: 4, text: 'stall' }],
      marker: [column],
    };
    const layout = layoutTimeline(readTimeline(stall), REFERENCE_WIDTH);
    const [marker] = layout.markers;
    // The side in the middle of "stall" is in two pieces, the other side in one.
    const [inner, outer] =
      column === 3 ? [marker.farSegments, marker.segments] : [marker.segments, marker.farSegments];
    expect(inner).toHaveLength(2);
    expect(outer).toEqual([[layout.columnTop, layout.columnBottom]]);
    expect(crossesText(layout)).toBe(false);
  });

  test.each([1, 2])('keeps a marked column off a text above a bar in a lower lane, at font scale %i', (scale) => {
    const above = {
      ...fiveCycles,
      bars: [
        { lane: 'I1', start: 3, end: 3, text: 'waiting' },
        { lane: 'I2', start: 3, end: 3, text: 'waiting' },
      ],
      marker: [3],
    };
    const layout = layoutTimeline(readTimeline(above), REFERENCE_WIDTH, scale);
    expect(layout.bars.map((bar) => bar.textInside)).toEqual([false, false]);
    expect(layout.markers[0].segments.length).toBeGreaterThan(1);
    expect(layout.markers[0].farSegments.length).toBeGreaterThan(1);
    expect(crossesText(layout)).toBe(false);
    expect(edgesCrossText(layout)).toBe(false);
    expect(layout.columnTop).toBeGreaterThanOrEqual(1);
    expect(layout.columnBottom).toBeGreaterThan(layout.lanes[1].bottom);
  });

  test.each([1, 2])('breaks a marker line around a text above a bar, at font scale %i', (scale) => {
    const chart = {
      ...cpu,
      bars: [...cpu.bars.slice(0, 2), { lane: 'CPU', start: 9, end: 16, text: 'P3' },
        { lane: 'CPU', start: 16, end: 17, text: 'P4, done' }],
      marker: [17],
    };
    const layout = layoutTimeline(readTimeline(chart), REFERENCE_WIDTH, scale);
    const p4 = layout.bars[3];
    expect(p4.textInside).toBe(false);
    expect(Math.abs(layout.markers[0].x - p4.textX)).toBeLessThan(
      (p4.text.length * CHARACTER_WIDTH * p4.fontSize) / 2,
    );
    expect(crossesText(layout)).toBe(false);
    // The line still comes down to the axis.
    expect(layout.markers[0].segments.at(-1)?.[1]).toBe(layout.axisY);
  });

  test('breaks a marker line around the text in the middle of a bar', () => {
    const cache = {
      axis: [0, 300],
      lanes: ['Cache'],
      bars: [{ lane: 'Cache', start: 100, end: 300, text: 'stale' }],
      marker: [200],
    };
    const layout = layoutTimeline(readTimeline(cache), REFERENCE_WIDTH);
    expect(layout.markers[0].segments).toHaveLength(2);
    expect(crossesText(layout)).toBe(false);
  });

  test('grows with the font size setting and keeps every tick inside the drawing', () => {
    const normal = layoutTimeline(readTimeline(cpu), 300);
    const large = layoutTimeline(readTimeline(cpu), 300, 1.5);
    expect(large.height).toBeGreaterThan(normal.height);
    for (const tick of large.ticks) {
      expect(tick.x).toBeGreaterThan(0);
      expect(tick.x).toBeLessThan(300);
    }
  });
});

describe('spokenSpan', () => {
  test('says one column as a single number, and a span from its start to its end', () => {
    expect(spokenSpan({ index: 0, lane: 0, start: 3, end: 3, text: 'EX' }, true)).toBe('3');
    expect(spokenSpan({ index: 0, lane: 0, start: 3, end: 4, text: 'stall' }, true)).toBe('3 to 4');
    expect(spokenSpan({ index: 0, lane: 0, start: 6, end: 9, text: 'P2' }, false)).toBe('6 to 9');
  });
});
