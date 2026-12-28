import { fireEvent, render, screen } from '@testing-library/react-native';
import { AccessibilityInfo, Dimensions, processColor, useColorScheme } from 'react-native';
import { Rect } from 'react-native-svg';

import { colors } from '@/theme/colors';

import * as motion from '../motion';
import { describeTimeline, Timeline } from '../Timeline';
import { layoutTimeline, readTimeline } from '../timelineLayout';

// React Native's Jest setup replaces useColorScheme with a mock that answers 'light'.
const colorScheme = jest.mocked(useColorScheme);

const cpu = {
  label: 'CPU over time',
  axis: [0, 17],
  lanes: ['CPU'],
  bars: [
    { lane: 'CPU', start: 0, end: 6, text: 'P1' },
    { lane: 'CPU', start: 6, end: 9, text: 'P2' },
  ],
  flash: [1],
};

/** Renders the timeline and gives it a width, as the phone does after its first layout. */
async function renderTimeline(state: Record<string, unknown>) {
  await render(<Timeline state={state} />);
  await fireEvent.layout(screen.getByRole('image'), { width: 320 });
}

afterEach(() => {
  colorScheme.mockReturnValue('light');
  jest.restoreAllMocks();
});

describe('describeTimeline', () => {
  test('says the label, the axis, each lane with its bars and what just changed', () => {
    expect(describeTimeline(cpu)).toBe(
      'CPU over time, 0 to 17. CPU: P1, 0 to 6; P2, 6 to 9. Just changed: P2, 6 to 9.',
    );
  });

  test('reads bars in time order, says empty lanes, markers, highlights and the footnote', () => {
    const state = {
      axis: [0, 7],
      lanes: ['Thread A', 'Thread B'],
      bars: [
        { lane: 'Thread A', start: 3, end: 4, text: 'write 39' },
        { lane: 'Thread A', start: 0, end: 1, text: 'read 40' },
      ],
      hl: [0],
      marker: [3],
      footnote: 'One thread runs at a time.',
    };
    expect(describeTimeline(state)).toBe(
      'Timeline, 0 to 7. Thread A: read 40, 0 to 1; write 39, 3 to 4. Thread B: empty. Marked: 3. ' +
        'Highlighted: write 39, 3 to 4. One thread runs at a time.',
    );
  });

  test('says a one-column bar as one number when the axis counts slots', () => {
    const state = { axis: [1, 3], slots: true, lanes: ['I1'], bars: [{ lane: 'I1', start: 2, end: 2, text: 'ID' }] };
    expect(describeTimeline(state)).toBe('Timeline, 1 to 3. I1: ID, 2.');
  });
});

describe('Timeline', () => {
  test('is one image to a screen reader, described in one line', async () => {
    await renderTimeline(cpu);
    expect(screen.getByRole('image', { name: describeTimeline(cpu) })).toBeOnTheScreen();
  });

  test('draws its bars, lanes and tick numbers once it knows its width', async () => {
    await render(<Timeline state={cpu} />);
    expect(screen.queryByTestId('timeline-bar-0')).toBeNull();

    await fireEvent.layout(screen.getByRole('image'), { width: 320 });
    expect(screen.getAllByTestId(/^timeline-bar-/)).toHaveLength(2);
    expect(screen.getAllByTestId(/^timeline-lane-/)).toHaveLength(1);
    expect(screen.getAllByTestId(/^timeline-tick-/).map((tick) => tick.props.testID)).toEqual([
      'timeline-tick-0',
      'timeline-tick-6',
      'timeline-tick-9',
      'timeline-tick-17',
    ]);
  });

  test('marks a changed bar with a thick outline as well as colour', async () => {
    await renderTimeline(cpu);
    expect(screen.getByTestId('timeline-bar-1')).toHaveProp('strokeWidth', 3);
    expect(screen.getByTestId('timeline-bar-0')).toHaveProp('strokeWidth', 1.5);
    expect(screen.getByTestId('timeline-glow-1')).toHaveProp('fillOpacity', 1);
    expect(screen.getByTestId('timeline-glow-0')).toHaveProp('fillOpacity', 0);
  });

  test('outlines a pointed-at bar without filling it', async () => {
    await renderTimeline({ ...cpu, flash: [], hl: [0] });
    expect(screen.getByTestId('timeline-bar-0')).toHaveProp('strokeWidth', 3);
    expect(screen.getByTestId('timeline-glow-0')).toHaveProp('fillOpacity', 0);
  });

  test('draws the styles: dashed, faint and strong', async () => {
    const bars = [
      { lane: 'CPU', start: 0, end: 4, text: 'stall', style: 'dashed' },
      { lane: 'CPU', start: 4, end: 8, text: 'skipped', style: 'faint' },
      { lane: 'CPU', start: 8, end: 12, text: 'chosen', style: 'strong' },
    ];
    await renderTimeline({ ...cpu, bars, flash: [] });
    expect(screen.getByTestId('timeline-bar-0')).toHaveProp('strokeDasharray', ['5', '3']);
    expect(screen.getByTestId('timeline-bar-2')).toHaveProp('strokeWidth', 2.5);
    // react-native-svg gathers a text's font settings into one prop.
    expect(screen.getByTestId('timeline-text-2').props.font).toMatchObject({ fontWeight: 'bold' });
    expect(screen.getByTestId('timeline-text-0').props.font).toMatchObject({ fontWeight: 'normal' });
  });

  test('draws each bar as three shapes: its fill and outline, its highlight and its text', async () => {
    await renderTimeline(cpu);
    expect(screen.getAllByTestId(/^timeline-(bar|glow|text)-1/)).toHaveLength(3);
    expect(screen.queryByTestId(/^timeline-outline-/)).toBeNull();
  });

  test('fits the highlight to the inner edge of the outline', async () => {
    await renderTimeline(cpu);
    const bar = screen.getByTestId('timeline-bar-1').props;
    const glow = screen.getByTestId('timeline-glow-1').props;
    // A 3 px outline centred on the edge reaches 1.5 px into the bar.
    expect(glow.x).toBeCloseTo(bar.x + 1.5);
    expect(glow.y).toBeCloseTo(bar.y + 1.5);
    expect(glow.width).toBeCloseTo(bar.width - 3);
    expect(glow.height).toBeCloseTo(bar.height - 3);
  });

  test('writes a text in two lines inside a narrow bar', async () => {
    const bars = [{ lane: 'CPU', start: 0, end: 3, text: 'P3, done' }];
    await renderTimeline({ ...cpu, bars, flash: [] });
    const first = screen.getByTestId('timeline-text-0');
    const second = screen.getByTestId('timeline-text-0-line2');
    expect(second.props.y[0]).toBeGreaterThan(first.props.y[0]);
    expect(second.props.x).toEqual(first.props.x);
    expect(screen.getByRole('image').props.accessibilityLabel).toContain('P3, done, 0 to 3');
  });

  test('fades only the fill and outline of a faint bar, keeping its highlight outline', async () => {
    const bars = [
      { lane: 'CPU', start: 0, end: 6, text: 'a', style: 'faint' },
      { lane: 'CPU', start: 6, end: 9, text: 'b', style: 'faint' },
    ];
    await renderTimeline({ ...cpu, bars, flash: [1] });
    const plain = screen.getByTestId('timeline-bar-0');
    expect(plain).toHaveProp('fillOpacity', 0.45);
    expect(plain).toHaveProp('strokeOpacity', 0.45);
    expect(screen.getByTestId('timeline-bar-1')).toHaveProp('strokeOpacity', 1);
    expect(screen.getByTestId('timeline-text-0')).toHaveProp('fillOpacity', 1);
    expect(plain.parent?.props.opacity).toBeUndefined();
  });

  test('writes the text of a changed or pointed-at bar in bold', async () => {
    const bars = [...cpu.bars, { lane: 'CPU', start: 9, end: 17, text: 'P3' }];
    await renderTimeline({ ...cpu, bars, flash: [1], hl: [2] });
    const weight = (index: number) => screen.getByTestId(`timeline-text-${index}`).props.font.fontWeight;
    expect([weight(0), weight(1), weight(2)]).toEqual(['normal', 'bold', 'bold']);
  });

  test('draws a marker as a dashed line in the text colour, with a cap above the lanes', async () => {
    await renderTimeline({ ...cpu, marker: [6], footnote: 'Ties: the lower number first.' });
    const line = screen.getByTestId('timeline-marker-0');
    expect(line).toHaveProp('strokeDasharray', ['4', '3']);
    expect(line).toHaveProp('stroke', { type: 0, payload: processColor(colors.light.text) });
    expect(line.props.y1).toBeLessThan(screen.getByTestId('timeline-lane-0').props.y);
    expect(screen.getByTestId('timeline-cap-0')).toBeOnTheScreen();
    expect(screen.getByText('Ties: the lower number first.')).toBeOnTheScreen();
  });

  test('marks a whole column with dashed edges and sides when the axis counts slots', async () => {
    await renderTimeline({ axis: [1, 4], slots: true, lanes: ['I1', 'I2'], bars: [], marker: [2] });
    const line = (part: string) => screen.getByTestId(`timeline-marker-0-${part}`).props;
    const [top, bottom, left, right] = ['top', 'bottom', 'left', 'right'].map(line);
    const column = screen.getByTestId('timeline-lane-0').props.width / 4;
    const lane = screen.getByTestId('timeline-lane-1').props;
    for (const side of [top, bottom, left, right]) expect(side.strokeDasharray).toEqual(['4', '3']);
    expect(right.x1 - left.x1).toBeCloseTo(column);
    expect([top.x1, top.x2]).toEqual([left.x1, right.x1]);
    expect(bottom.y1).toBeGreaterThanOrEqual(lane.y + lane.height);
    expect([left.y1, left.y2]).toEqual([top.y1, bottom.y1]);
    expect(screen.queryByTestId('timeline-cap-0')).toBeNull();
  });

  test('draws a side of a marked column in two pieces around a text', async () => {
    const bars = [{ lane: 'I1', start: 2, end: 3, text: 'stall' }];
    await renderTimeline({ axis: [1, 4], slots: true, lanes: ['I1'], bars, marker: [2] });
    expect(screen.getByTestId('timeline-marker-0-right-part2')).toBeOnTheScreen();
    expect(screen.queryByTestId('timeline-marker-0-left-part2')).toBeNull();
  });

  /** Where each testID comes in the drawing: a later one is drawn on top. */
  const drawnAt = (testID: string) => {
    const at = JSON.stringify(screen.toJSON()).indexOf(`"testID":"${testID}"`);
    expect(at).toBeGreaterThan(-1);
    return at;
  };

  test('draws changed and pointed-at bars after the others, keeping their own drawing', async () => {
    const bars = [...cpu.bars, { lane: 'CPU', start: 9, end: 17, text: 'P3' }];
    await renderTimeline({ ...cpu, bars, flash: [], hl: [0] });
    expect(drawnAt('timeline-bar-0')).toBeGreaterThan(drawnAt('timeline-bar-2'));

    const moving = jest.spyOn(motion, 'useMovingValue');
    await screen.rerender(<Timeline state={{ ...cpu, bars, flash: [1] }} />);
    expect(drawnAt('timeline-bar-1')).toBeGreaterThan(drawnAt('timeline-bar-2'));
    expect(drawnAt('timeline-bar-0')).toBeLessThan(drawnAt('timeline-bar-2'));
    expect(growingTo(moving.mock.calls)).toEqual([]);
  });

  test('draws a marker under the bar texts and over the bars', async () => {
    await renderTimeline({ ...cpu, marker: [3] });
    expect(drawnAt('timeline-marker-0')).toBeGreaterThan(drawnAt('timeline-glow-1'));
    expect(drawnAt('timeline-marker-0')).toBeLessThan(drawnAt('timeline-text-0'));
    expect(screen.getByTestId('timeline-marker-0-part2')).toBeOnTheScreen();
  });

  test('keeps a highlighted faint bar faint and unlike a strong one', async () => {
    const bars = [
      { lane: 'CPU', start: 0, end: 6, text: 'a', style: 'faint' },
      { lane: 'CPU', start: 6, end: 9, text: 'b', style: 'strong' },
      { lane: 'CPU', start: 9, end: 17, text: 'c', style: 'faint' },
    ];
    await renderTimeline({ ...cpu, bars, flash: [0, 1], hl: [2] });
    expect(screen.getByTestId('timeline-glow-0')).toHaveProp('fillOpacity', 0.45);
    expect(screen.getByTestId('timeline-glow-1')).toHaveProp('fillOpacity', 1);
    const weight = (index: number) => screen.getByTestId(`timeline-text-${index}`).props.font.fontWeight;
    expect([weight(0), weight(1), weight(2)]).toEqual(['normal', 'bold', 'normal']);
  });

  test('eases the lane tracks and names when the lanes move down', async () => {
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderTimeline({ ...cpu, flash: [] });
    moving.mockClear();

    const next = { ...cpu, flash: [], marker: [9] };
    await screen.rerender(<Timeline state={next} />);
    const { fontScale } = Dimensions.get('window');
    const lane = layoutTimeline(readTimeline(next), 320, fontScale).lanes[0];
    const targets = moving.mock.calls.map((call) => call[0]);
    expect(targets).toContain(lane.top);
    expect(targets).toContain(lane.nameY);
    // The track takes its y from the moving value, not straight from the layout.
    expect(screen.getByTestId('timeline-lane-0').props.y).toBeLessThan(lane.top);
  });

  test('gives only a dashed bar a dash prop', async () => {
    const drawn = jest.spyOn(Rect.prototype, 'render');
    const bars = [
      { lane: 'CPU', start: 0, end: 6, text: 'a' },
      { lane: 'CPU', start: 6, end: 9, text: 'b', style: 'dashed' },
    ];
    await renderTimeline({ ...cpu, bars, flash: [] });
    const propsOf = (testID: string) =>
      drawn.mock.contexts
        .map((rect: unknown) => (rect as { props: Record<string, unknown> }).props)
        .find((props: Record<string, unknown>) => props.testID === testID) ?? {};
    expect(propsOf('timeline-bar-1')).toHaveProperty('strokeDasharray', '5 3');
    expect(propsOf('timeline-bar-0')).toHaveProperty('height');
    expect(propsOf('timeline-bar-0')).not.toHaveProperty('strokeDasharray');
  });

  test('keeps the whole outline of a marked column inside the drawing', async () => {
    await renderTimeline({ axis: [1, 4], slots: true, lanes: ['I1'], bars: [], marker: [2] });
    expect(screen.getByTestId('timeline-marker-0-top').props.y1).toBeGreaterThanOrEqual(1);
  });

  /** The places the bars that are growing from nothing are heading for. */
  const growingTo = (calls: unknown[][]) =>
    calls.filter((call) => call[2] === 0 && call[0] !== 1).map((call) => call[0] as number);

  test('grows nothing when the block is first drawn', async () => {
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderTimeline(cpu);
    expect(moving.mock.calls.length).toBeGreaterThan(0);
    expect(growingTo(moving.mock.calls)).toEqual([]);
  });

  test('grows a bar inserted in the middle of the list, and keeps the others their own', async () => {
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderTimeline({ ...cpu, flash: [] });
    const widthOf = (index: number) => screen.getByTestId(`timeline-bar-${index}`).props.width;
    const [p1, p2] = [widthOf(0), widthOf(1)];
    moving.mockClear();

    const bars = [cpu.bars[0], { lane: 'CPU', start: 9, end: 17, text: 'P3' }, cpu.bars[1]];
    await screen.rerender(<Timeline state={{ ...cpu, bars, flash: [1] }} />);
    // Only the new bar, now second in the list, starts from nothing.
    expect(widthOf(1)).toBe(0);
    expect(new Set(growingTo(moving.mock.calls)).size).toBe(1);
    // P2 moved from place 1 to place 2 in the list, and still heads for its own width.
    expect([widthOf(0), widthOf(2)]).toEqual([p1, p2]);
  });

  test('grows a new bar that is not in flash', async () => {
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderTimeline({ ...cpu, flash: [] });
    moving.mockClear();

    const bars = [...cpu.bars, { lane: 'CPU', start: 9, end: 17, text: 'P3' }];
    await screen.rerender(<Timeline state={{ ...cpu, bars, flash: [] }} />);
    expect(growingTo(moving.mock.calls).length).toBeGreaterThan(0);
  });

  test('eases a bar that changes its end or lane place, its text with it', async () => {
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderTimeline({ ...cpu, flash: [] });
    moving.mockClear();

    const bars = [cpu.bars[0], { lane: 'CPU', start: 6, end: 13, text: 'P2' }];
    const next = { ...cpu, bars, flash: [], marker: [13] };
    await screen.rerender(<Timeline state={next} />);
    expect(growingTo(moving.mock.calls)).toEqual([]);
    // The marker row moves the lane down; the bar and its text head for their new places.
    const { fontScale } = Dimensions.get('window');
    const bar = layoutTimeline(readTimeline(next), 320, fontScale).bars[1];
    const targets = moving.mock.calls.map((call) => call[0]);
    for (const target of [bar.x, bar.y, bar.width, bar.textX, bar.textY]) {
      expect(targets).toContain(target);
    }
  });

  test('tells every moving value to jump when the phone asks for less motion', async () => {
    jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValueOnce(true);
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderTimeline({ ...cpu, flash: [] });
    moving.mockClear();

    const bars = [...cpu.bars, { lane: 'CPU', start: 9, end: 17, text: 'P3' }];
    await screen.rerender(<Timeline state={{ ...cpu, bars }} />);
    expect(moving.mock.calls.length).toBeGreaterThan(0);
    expect(moving.mock.calls.every((call) => call[1] === true)).toBe(true);
  });

  test('shows the state at once when told to', async () => {
    const moving = jest.spyOn(motion, 'useMovingValue');
    await renderTimeline({ ...cpu, flash: [] });
    moving.mockClear();

    await screen.rerender(<Timeline state={cpu} instant />);
    expect(moving.mock.calls.length).toBeGreaterThan(0);
    expect(moving.mock.calls.every((call) => call[1] === true)).toBe(true);
  });

  test('uses the dark colours when the phone is in dark mode', async () => {
    colorScheme.mockReturnValue('dark');
    await renderTimeline(cpu);
    expect(screen.getByTestId('timeline-lane-0')).toHaveProp('fill', {
      type: 0,
      payload: processColor(colors.dark.cell),
    });
    expect(screen.getByTestId('timeline-glow-1')).toHaveProp('fill', {
      type: 0,
      payload: processColor(colors.dark.accentFill),
    });
  });
});
