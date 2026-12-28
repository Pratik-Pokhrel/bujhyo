import { MAX_CELLS, MAX_VALUE_LENGTH } from '../../blocks/layout';
import type { SceneActor, SceneStep } from '../../player/scene';
import { checkScene } from '../block-fields';
import { MAX_LABEL } from '../lesson';

const tape = (fields: Record<string, unknown> = {}): SceneActor => ({
  id: 'refs',
  type: 'tape',
  label: 'Pages requested',
  items: [7, 0, 1],
  ...fields,
});

const grid = (fields: Record<string, unknown> = {}): SceneActor => ({
  id: 'frames',
  type: 'memoryGrid',
  label: 'Memory',
  slots: 3,
  ...fields,
});

/** One step for each argument, with those changes. */
const steps = (...changes: Record<string, unknown>[]): SceneStep[] =>
  changes.map((set) => ({ set }));

const VALUE = `must be a number or a string of at most ${MAX_VALUE_LENGTH} characters, or null for an empty cell`;
const BLANK = 'must not be blank; write null for an empty cell';
const CONTROL = 'must not contain line breaks, tabs or other control characters';

describe('block fields where the lesson writes them', () => {
  test('accepts a tape and a memory grid that change at every step', () => {
    const changes = steps(
      { refs: { cursor: 0 }, frames: { cells: [7, null, null], flash: [0] } },
      { refs: { cursor: 2 }, frames: { cells: [7, 0, 1], flash: [1, 2] } },
      { refs: { cursor: null, label: 'Pages, all served' }, frames: { flash: [] } },
    );
    expect(checkScene([tape(), grid()], changes)).toEqual([]);
  });

  test('accepts empty cells and values up to the longest that fits', () => {
    const longest = 'x'.repeat(MAX_VALUE_LENGTH);
    // A zero-width joiner inside a word is part of its spelling.
    const joined = 'क्\u200dष';
    // The Arabic end of ayah is a format character that can be seen.
    const ayah = '\u06dd';
    const items = [null, ' a ', joined, ayah, longest, Number('9'.repeat(MAX_VALUE_LENGTH))];
    expect(checkScene([tape({ items })], steps({}))).toEqual([]);
  });

  test('rejects blank values and control characters, since null is the empty cell', () => {
    const changes = steps({ frames: { cells: ['', '\n', 'a\u007f'] } });
    expect(checkScene([tape({ items: ['', '   ', 'a\tb'] }), grid()], changes)).toEqual([
      `scene.actors.0.items.0: ${BLANK}`,
      `scene.actors.0.items.1: ${BLANK}`,
      `scene.actors.0.items.2: ${CONTROL}`,
      `steps.0.set.frames.cells.0: ${BLANK}`,
      `steps.0.set.frames.cells.1: ${CONTROL}`,
      `steps.0.set.frames.cells.2: ${CONTROL}`,
    ]);
  });

  test('rejects every kind of control character and line break', () => {
    const items = ['\r', '\u0000', '\u001b', '\u0085', 'a\u2028b', 'a\u2029b'];
    expect(checkScene([tape({ items })], steps({}))).toEqual(
      items.map((_item, index) => `scene.actors.0.items.${index}: ${CONTROL}`),
    );
  });

  test('rejects a value made only of characters that draw nothing', () => {
    const items = ['\u200b', '\u00ad', '\u3164', '\ufe0f', '\u034f'];
    expect(checkScene([tape({ items })], steps({}))).toEqual(
      items.map((_item, index) => `scene.actors.0.items.${index}: ${BLANK}`),
    );
  });

  test('accepts exactly the limits', () => {
    const full = Array.from({ length: MAX_CELLS }, () => 1);
    const last = MAX_CELLS - 1;
    const actors = [
      tape({ items: full, cursor: last }),
      grid({ slots: 1 }),
      grid({ id: 'big', slots: MAX_CELLS, cells: full }),
    ];
    const changes = steps({ big: { flash: [last] }, refs: { label: 'x'.repeat(MAX_LABEL) } });
    expect(checkScene(actors, changes)).toEqual([]);
  });

  test('rejects one cell more than a block can draw', () => {
    const cells = Array.from({ length: MAX_CELLS + 1 }, () => 1);
    expect(checkScene([grid({ slots: MAX_CELLS, cells })], steps({}))).toEqual([
      `scene.actors.0.cells: must be a list of at most ${MAX_CELLS} values`,
      `steps.0: "frames" has ${MAX_CELLS + 1} cells but only ${MAX_CELLS} slots`,
    ]);
  });

  test('rejects a highlight that names a slot twice', () => {
    expect(checkScene([grid()], steps({ frames: { flash: [0, 0, 2] } }))).toEqual([
      'steps.0.set.frames.flash: must be a list of different slot indexes, counted from 0',
    ]);
  });

  test('leaves the state of actors that share an id alone', () => {
    const actors = [tape({ id: 'a', curser: 1 }), grid({ id: 'a' })];
    expect(checkScene(actors, steps({ a: { cursor: 1 } }))).toEqual([
      'unknown field "scene.actors.0.curser" (check the spelling)',
    ]);
  });

  test('rejects a block that is not built yet, once, on its actor', () => {
    const table = { id: 'chart', type: 'table', rows: [] };
    expect(checkScene([table], steps({ chart: { rows: [1] } }))).toEqual([
      'scene.actors.0: block "table" is not built yet',
    ]);
  });

  test('rejects misspelled fields in the scene and in steps', () => {
    expect(checkScene([tape({ curser: 1 })], steps({ refs: { item: [1] } }))).toEqual([
      'unknown field "scene.actors.0.curser" (check the spelling)',
      'unknown field "steps.0.set.refs.item" (check the spelling)',
    ]);
  });

  test('rejects a step that changes an id or a type, or whose change is not an object', () => {
    const changes = steps({ refs: { id: 'other', type: 'memoryGrid' } }, { refs: [1] });
    expect(checkScene([tape()], changes)).toEqual([
      "steps.0.set.refs.id: a step cannot change an actor's id",
      "steps.0.set.refs.type: a step cannot change an actor's type",
      'steps.1.set.refs: must be an object with the fields to change',
    ]);
  });

  test('rejects a highlight written in the scene, since it would never show', () => {
    expect(checkScene([grid({ flash: [0] })], steps({}))).toEqual([
      'scene.actors.0.flash: "flash" lasts for one step only, so set it in that step',
    ]);
  });

  test('checks the values of a tape', () => {
    const tooMany = Array.from({ length: MAX_CELLS + 1 }, () => 1);
    const changes = steps({ refs: { items: [1, 'x'.repeat(MAX_VALUE_LENGTH + 1), true] } });
    expect(checkScene([tape({ items: tooMany, cursor: -1 })], changes)).toEqual([
      `scene.actors.0.items: must be a list of at most ${MAX_CELLS} values`,
      'scene.actors.0.cursor: must be the index of an item, counted from 0, or null for no cursor',
      `steps.0.set.refs.items.1: ${VALUE}`,
      `steps.0.set.refs.items.2: ${VALUE}`,
    ]);
  });

  test('checks the values of a memory grid, and labels changed by a step', () => {
    const changes = steps(
      { frames: { slots: MAX_CELLS + 1, cells: 'full', flash: [0.5] } },
      { frames: { slots: 2.5, label: ' ' } },
      { frames: { label: 'x'.repeat(41) } },
    );
    expect(checkScene([grid({ slots: 0, cells: [1234567] })], changes)).toEqual([
      `scene.actors.0.slots: must be a whole number from 1 to ${MAX_CELLS}`,
      `scene.actors.0.cells.0: ${VALUE}`,
      `steps.0.set.frames.slots: must be a whole number from 1 to ${MAX_CELLS}`,
      `steps.0.set.frames.cells: must be a list of at most ${MAX_CELLS} values`,
      'steps.0.set.frames.flash: must be a list of different slot indexes, counted from 0',
      `steps.1.set.frames.slots: must be a whole number from 1 to ${MAX_CELLS}`,
      'steps.1.set.frames.label: must be text of at most 40 characters, not blank',
      'steps.2.set.frames.label: must be text of at most 40 characters, not blank',
    ]);
  });
});

describe('what every step shows', () => {
  test('rejects a cursor past the last item, once, at the first step that shows it', () => {
    expect(checkScene([tape()], steps({}, { refs: { cursor: 3 } }, {}, {}))).toEqual([
      'steps.1: "refs" cursor 3 points past the last item (the tape has 3 items, counted from 0)',
    ]);
  });

  test('reports a problem again when it comes back after being fixed', () => {
    const items = [1, 2, 3, 4, 5, 6, 7];
    const changes = steps(
      {},
      {},
      { refs: { cursor: 7 } },
      {},
      { refs: { cursor: 3 } },
      {},
      { refs: { cursor: 7 } },
    );
    const problem = '"refs" cursor 7 points past the last item (the tape has 7 items, counted from 0)';
    expect(checkScene([tape({ items })], changes)).toEqual([
      `steps.2: ${problem}`,
      `steps.6: ${problem}`,
    ]);
  });

  test('reports a lasting problem at every step that writes a field behind it', () => {
    const cells = [1, 2, 3, 4];
    const changes = steps({}, { frames: { cells } }, { frames: { cells } }, {}, { frames: { cells } });
    const problem = '"frames" has 4 cells but only 3 slots';
    expect(checkScene([grid()], changes)).toEqual([
      `steps.1: ${problem}`,
      `steps.2: ${problem}`,
      `steps.4: ${problem}`,
    ]);
  });

  test('reports a cursor again when a step sets it again, not while it only lasts', () => {
    const changes = steps({}, { refs: { cursor: 3 } }, { refs: { cursor: 3 } }, {});
    const problem = '"refs" cursor 3 points past the last item (the tape has 3 items, counted from 0)';
    expect(checkScene([tape()], changes)).toEqual([`steps.1: ${problem}`, `steps.2: ${problem}`]);
  });

  test('reports a lasting problem again when a step writes the other field behind it', () => {
    const changes = steps(
      { refs: { cursor: 3 }, frames: { cells: [1, 2, 3, 4] } },
      { refs: { items: [4, 5, 6] }, frames: { slots: 3 } },
    );
    const cursor = '"refs" cursor 3 points past the last item (the tape has 3 items, counted from 0)';
    const cells = '"frames" has 4 cells but only 3 slots';
    expect(checkScene([tape(), grid()], changes)).toEqual([
      `steps.0: ${cursor}`,
      `steps.0: ${cells}`,
      `steps.1: ${cursor}`,
      `steps.1: ${cells}`,
    ]);
  });

  test('reports a highlight past the last slot at every step that sets it', () => {
    const changes = steps(
      { frames: { flash: [3] } },
      {},
      { frames: { flash: [3] } },
      { frames: { flash: [3] } },
    );
    const problem =
      '"frames" flash 3 points past the last slot (the grid has 3 slots, counted from 0)';
    expect(checkScene([grid()], changes)).toEqual([
      `steps.0: ${problem}`,
      `steps.2: ${problem}`,
      `steps.3: ${problem}`,
    ]);
  });

  test('rejects a cursor that a shorter tape leaves behind', () => {
    const changes = steps({ refs: { cursor: 2 } }, { refs: { items: [1] } });
    expect(checkScene([tape()], changes)).toEqual([
      'steps.1: "refs" cursor 2 points past the last item (the tape has 1 item, counted from 0)',
    ]);
  });

  test('rejects more cells than slots, and a highlight past the last slot', () => {
    const changes = steps({ frames: { cells: [1, 2, 3, 4], flash: [3, 1, 5] } });
    expect(checkScene([grid()], changes)).toEqual([
      'steps.0: "frames" has 4 cells but only 3 slots',
      'steps.0: "frames" flash 3, 5 points past the last slot (the grid has 3 slots, counted from 0)',
    ]);
  });

  test('checks a highlight against the slots of its own step only', () => {
    // Slot 4 (index 3) is highlighted while the grid has 4 slots. The highlight does not
    // last into the next step, where the grid is back to 3 slots but still has 4 cells.
    const changes = steps(
      { frames: { slots: 4, cells: [1, 2, 3, 4], flash: [3] } },
      { frames: { slots: 3 } },
    );
    expect(checkScene([grid()], changes)).toEqual([
      'steps.1: "frames" has 4 cells but only 3 slots',
    ]);
  });

  test('rejects a tape without items and a memory grid without slots', () => {
    const bare = [
      { id: 'refs', type: 'tape' },
      { id: 'frames', type: 'memoryGrid' },
    ];
    expect(checkScene(bare, steps({}))).toEqual([
      'steps.0: "refs" is a tape without "items"',
      'steps.0: "frames" is a memory grid without "slots"',
    ]);
  });

  test('counts fields that the first step sets, even when the scene leaves them out', () => {
    const changes = steps({ refs: { items: [1, 2], cursor: 1 }, frames: { slots: 2 } });
    const bare = [
      { id: 'refs', type: 'tape' },
      { id: 'frames', type: 'memoryGrid' },
    ];
    expect(checkScene(bare, changes)).toEqual([]);
  });
});

describe('a timeline', () => {
  const chart = (fields: Record<string, unknown> = {}): SceneActor => ({
    id: 'cpu',
    type: 'timeline',
    label: 'CPU over time',
    axis: [0, 17],
    lanes: ['CPU'],
    ...fields,
  });
  const bar = (start: number, end: number, text: string, extra: Record<string, unknown> = {}) => ({
    lane: 'CPU',
    start,
    end,
    text,
    ...extra,
  });

  test('accepts a chart that grows one bar per step, with markers, styles and a footnote', () => {
    const changes = steps(
      { cpu: { bars: [bar(0, 6, 'P1')], flash: [0], footnote: 'Ties: the lower number first.' } },
      { cpu: { bars: [bar(0, 6, 'P1'), bar(6, 9, 'P2', { style: 'strong' })], flash: [1], marker: [9] } },
      { cpu: { hl: [0, 1] } },
    );
    expect(checkScene([chart({ bars: [] })], changes)).toEqual([]);
  });

  test('accepts an axis of numbered columns with one-column bars', () => {
    const pipeline = chart({
      axis: [1, 9],
      slots: true,
      lanes: ['I1', 'I2'],
      bars: [
        { lane: 'I1', start: 1, end: 1, text: 'IF' },
        { lane: 'I2', start: 3, end: 4, text: 'stall', style: 'dashed' },
      ],
    });
    expect(checkScene([pipeline], steps({}))).toEqual([]);
  });

  test('checks every field where the lesson writes it', () => {
    const changes = steps({
      cpu: {
        axis: [5, 5],
        slots: 'yes',
        lanes: ['CPU', 'CPU', ' ', 'a much too long lane'],
        marker: [1, 2, 3, 4],
        footnote: 'two\nlines',
        flash: [0, 0],
        hl: [-1],
      },
    });
    expect(checkScene([chart()], changes)).toEqual([
      'steps.0.set.cpu.axis: must be [first, last], two numbers with the first smaller',
      'steps.0.set.cpu.slots: must be true or false',
      'steps.0.set.cpu.lanes.2: must be text of at most 12 characters, not blank',
      'steps.0.set.cpu.lanes.3: must be text of at most 12 characters, not blank',
      'steps.0.set.cpu.lanes: two lanes share a name',
      'steps.0.set.cpu.marker: must be a list of at most 3 numbers on the axis',
      'steps.0.set.cpu.footnote: must not contain line breaks, tabs or other control characters',
      'steps.0.set.cpu.flash: must be a list of different bar indexes, counted from 0',
      'steps.0.set.cpu.hl: must be a list of different bar indexes, counted from 0',
    ]);
  });

  test('checks each bar where the lesson writes it', () => {
    const bars = [
      { lane: '', start: '0', end: 6, text: '', colour: 'red' },
      { lane: 'CPU', start: 0, end: 6, text: 'x'.repeat(17), style: 'bright' },
      'P1',
    ];
    expect(checkScene([chart({ bars })], steps({}))).toEqual([
      'unknown field "scene.actors.0.bars.0.colour" (check the spelling)',
      'scene.actors.0.bars.0.lane: must be the name of one of the lanes',
      'scene.actors.0.bars.0.start: must be a number',
      'scene.actors.0.bars.0.text: must be text of at most 16 characters, not blank',
      'scene.actors.0.bars.1.text: must be text of at most 16 characters, not blank',
      'scene.actors.0.bars.1.style: must be one of "dashed", "faint", "strong"',
      'scene.actors.0.bars.2: must be an object with lane, start, end and text',
    ]);
  });

  test('rejects a highlight written in the scene, since it would never show', () => {
    expect(checkScene([chart({ flash: [0], hl: [0] })], steps({}))).toEqual([
      'scene.actors.0.flash: "flash" lasts for one step only, so set it in that step',
      'scene.actors.0.hl: "hl" lasts for one step only, so set it in that step',
    ]);
  });

  test('rejects a chart without an axis or lanes', () => {
    const { axis: _axis, lanes: _lanes, ...bare } = chart();
    expect(checkScene([bare as SceneActor], steps({}))).toEqual([
      'steps.0: "cpu" is a timeline without "axis"',
      'steps.0: "cpu" is a timeline without "lanes"',
    ]);
  });

  test('rejects bars in a lane that does not exist, or outside the axis', () => {
    const bars = [bar(0, 6, 'P1', { lane: 'GPU' }), bar(10, 20, 'P2'), bar(9, 9, 'P3')];
    expect(checkScene([chart({ bars })], steps({}))).toEqual([
      'steps.0: "cpu" bar 0 is in lane "GPU", which is not one of the lanes',
      'steps.0: "cpu" bar 1 runs outside the axis (0 to 17)',
      'steps.0: "cpu" bar 2 must end after it starts',
    ]);
  });

  test('rejects an axis of columns that is not whole or too long, and markers off the axis', () => {
    expect(checkScene([chart({ slots: true, axis: [0, 40] })], steps({}))).toEqual([
      'steps.0: "cpu" has an axis that counts more than 32 columns when "slots" is true',
    ]);
    expect(checkScene([chart({ marker: [-1, 4, 18] })], steps({}))).toEqual([
      'steps.0: "cpu" marker -1, 18 is outside the axis (0 to 17)',
    ]);
  });

  test('rejects bar texts that would run into each other on a small phone', () => {
    const bars = [bar(9, 10, 'P3, done'), bar(10, 11, 'P4, done')];
    expect(checkScene([chart({ bars })], steps({}))).toEqual([
      'steps.0: "cpu" the texts of bars 0 and 1 run into each other on a 320 px wide phone; shorten them or make the bars wider',
    ]);
  });

  test('rejects bar texts that run into each other only at twice the font size', () => {
    const bars = [bar(5, 6, 'done 1'), bar(8, 9, 'done 2')];
    expect(checkScene([chart({ bars })], steps({}))).toEqual([
      'steps.0: "cpu" the texts of bars 0 and 1 run into each other on a 320 px wide phone at twice the font size; shorten them or make the bars wider',
    ]);
  });

  test('rejects bars that overlap in a lane', () => {
    const bars = [bar(0, 6, 'P1'), bar(6, 9, 'P2'), bar(8, 12, 'P3')];
    expect(checkScene([chart({ bars })], steps({}))).toEqual([
      'steps.0: "cpu" bars 1 and 2 overlap in lane "CPU"',
    ]);
    const columns = chart({ axis: [1, 6], slots: true, lanes: ['I1', 'I2'] });
    const column = (lane: string, start: number, end: number) => ({ lane, start, end, text: 'IF' });
    expect(
      checkScene([columns], steps({ cpu: { bars: [column('I1', 1, 3), column('I2', 3, 4)] } })),
    ).toEqual([]);
    expect(
      checkScene([columns], steps({ cpu: { bars: [column('I2', 1, 3), column('I2', 3, 4)] } })),
    ).toEqual(['steps.0: "cpu" bars 0 and 1 overlap in lane "I2"']);
  });

  test('rejects a marker between columns when the axis counts slots', () => {
    const columns = chart({ axis: [1, 6], slots: true, marker: [2, 2.5] });
    expect(checkScene([columns], steps({}))).toEqual([
      'steps.0: "cpu" marker 2.5 must be a whole number when "slots" is true',
    ]);
    expect(checkScene([chart({ marker: [2.5] })], steps({}))).toEqual([]);
  });

  test('rejects two markers at the same value', () => {
    expect(checkScene([chart({ marker: [3, 3] })], steps({}))).toEqual([
      'scene.actors.0.marker: two markers share a value',
    ]);
  });

  test('accepts a footnote of 100 characters and rejects 101', () => {
    expect(checkScene([chart({ footnote: 'x'.repeat(100) })], steps({}))).toEqual([]);
    expect(checkScene([chart({ footnote: 'x'.repeat(101) })], steps({}))).toEqual([
      'scene.actors.0.footnote: must be text of at most 100 characters, not blank',
    ]);
  });

  test('rejects highlights past the last bar, and a bar both changed and pointed at', () => {
    const changes = steps(
      { cpu: { bars: [bar(0, 6, 'P1')], flash: [1], hl: [3] } },
      { cpu: { flash: [0], hl: [0] } },
    );
    expect(checkScene([chart()], changes)).toEqual([
      'steps.0: "cpu" flash 1 points past the last bar (the timeline has 1 bar, counted from 0)',
      'steps.0: "cpu" hl 3 points past the last bar (the timeline has 1 bar, counted from 0)',
      'steps.1: "cpu" bar 0 is in both "flash" and "hl"; a changed bar needs only "flash"',
    ]);
  });
});
