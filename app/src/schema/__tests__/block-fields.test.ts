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
    const timeline = { id: 'chart', type: 'timeline', bars: [] };
    expect(checkScene([timeline], steps({ chart: { bars: [1] } }))).toEqual([
      'scene.actors.0: block "timeline" is not built yet',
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
