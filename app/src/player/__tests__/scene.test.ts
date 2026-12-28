import { sceneAt, type SceneActor, type SceneStep } from '../scene';

const actors: SceneActor[] = [
  { id: 'refs', type: 'tape', label: 'Pages requested', items: [7, 0, 1, 2] },
  { id: 'frames', type: 'memoryGrid', label: 'Memory (3 frames)', slots: 3 },
];

const steps: SceneStep[] = [
  { set: { refs: { cursor: 0 }, frames: { cells: [null, null, null] } } },
  { set: { frames: { cells: [7, null, null], flash: [0] } } },
  {},
  { set: { refs: { cursor: 2 }, frames: { cells: [7, 0, 1], flash: [1, 2] } } },
  { set: { frames: { flash: [] } } },
];

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

describe('scene state at a step', () => {
  test('before the first step, each actor has its own fields, without id and type', () => {
    expect(sceneAt(actors, steps, -1)).toEqual({
      refs: { label: 'Pages requested', items: [7, 0, 1, 2] },
      frames: { label: 'Memory (3 frames)', slots: 3 },
    });
  });

  test('each step merges its changes into the actors it names', () => {
    expect(sceneAt(actors, steps, 1)).toEqual({
      refs: { label: 'Pages requested', items: [7, 0, 1, 2], cursor: 0 },
      frames: { label: 'Memory (3 frames)', slots: 3, cells: [7, null, null], flash: [0] },
    });
  });

  test('a step without changes shows the step before, without its highlight', () => {
    const { flash: _flash, ...frames } = sceneAt(actors, steps, 1).frames;
    expect(sceneAt(actors, steps, 2)).toEqual({ ...sceneAt(actors, steps, 1), frames });
  });

  test('a highlight (flash) lasts only for the step that sets it', () => {
    expect(sceneAt(actors, steps, 1).frames.flash).toEqual([0]);
    expect(sceneAt(actors, steps, 2).frames).not.toHaveProperty('flash');
    expect(sceneAt(actors, steps, 3).frames.flash).toEqual([1, 2]);
  });

  test('a highlight written in the scene never shows', () => {
    const lit: SceneActor[] = [{ id: 'frames', type: 'memoryGrid', slots: 3, flash: [0] }];
    expect(sceneAt(lit, [], -1).frames).toEqual({ slots: 3 });
    expect(sceneAt(lit, [{}], 0).frames).toEqual({ slots: 3 });
  });

  test('only a memory grid loses its highlight, whatever the type is called', () => {
    const others: SceneActor[] = [
      { id: 'refs', type: 'tape', items: [1], flash: [0] },
      { id: 'odd', type: 'constructor', flash: [0] },
    ];
    const state = sceneAt(others, [{}], 0);
    expect(state.refs.flash).toEqual([0]);
    expect(state.odd.flash).toEqual([0]);
  });

  test('a field stays until a later step changes it', () => {
    const last = sceneAt(actors, steps, 4);
    expect(last.refs.cursor).toBe(2);
    expect(last.frames.cells).toEqual([7, 0, 1]);
    expect(last.frames.flash).toEqual([]);
  });

  test('going back is computing the earlier step: the result does not depend on call order', () => {
    const fresh = sceneAt(actors, steps, 1);
    sceneAt(actors, steps, 4);
    sceneAt(actors, steps, 3);
    expect(sceneAt(actors, steps, 1)).toEqual(fresh);
  });

  test('a step past the end counts as the last step', () => {
    expect(sceneAt(actors, steps, 99)).toEqual(sceneAt(actors, steps, 4));
  });

  test('changes to an unknown actor, and changes that are not objects, are ignored', () => {
    const odd: SceneStep[] = [{ set: { cache: { cells: [1] }, frames: [1, 2], refs: 'x' } }];
    expect(sceneAt(actors, odd, 0)).toEqual(sceneAt(actors, odd, -1));
  });

  test('an actor id that names an object built-in is still just an unknown actor', () => {
    const odd: SceneStep[] = [{ set: { constructor: { cells: [1] }, tostring: { x: 1 } } }];
    expect(sceneAt(actors, odd, 0)).toEqual(sceneAt(actors, odd, -1));
  });

  test('never changes the lesson data', () => {
    const frozenActors = deepFreeze(structuredClone(actors));
    const frozenSteps = deepFreeze(structuredClone(steps));
    expect(() => sceneAt(frozenActors, frozenSteps, 4)).not.toThrow();
    expect(frozenActors).toEqual(actors);
    expect(frozenSteps).toEqual(steps);
  });
});

describe('a timeline', () => {
  test('loses its flash and hl after the step that sets them, and keeps its bars', () => {
    const chart: SceneActor[] = [{ id: 'cpu', type: 'timeline', axis: [0, 9], lanes: ['CPU'] }];
    const bars = [{ lane: 'CPU', start: 0, end: 6, text: 'P1' }];
    const timelineSteps = [{ set: { cpu: { bars, flash: [0], hl: [0] } } }, {}];
    expect(sceneAt(chart, timelineSteps, 0).cpu).toMatchObject({ bars, flash: [0], hl: [0] });
    const later = sceneAt(chart, timelineSteps, 1).cpu;
    expect(later.bars).toEqual(bars);
    expect(later).not.toHaveProperty('flash');
    expect(later).not.toHaveProperty('hl');
  });
});

describe('a table', () => {
  test('loses its highlights and tags after the step that sets them, and keeps its cells', () => {
    const table: SceneActor[] = [{ id: 'procs', type: 'table', cols: ['Process', 'Burst'], rows: [['P1', 6]] }];
    const marks = { flash: [[0, 1]], hl: [[0, 0]], hlRows: [0], cellTag: { '0,1': 'new' }, rowTag: { 0: 'done' } };
    const tableSteps = [{ set: { procs: { colMark: { 1: 'tested' }, ...marks } } }, {}];
    expect(sceneAt(table, tableSteps, 0).procs).toMatchObject(marks);
    const later = sceneAt(table, tableSteps, 1).procs;
    expect(later.rows).toEqual([['P1', 6]]);
    expect(later.colMark).toEqual({ 1: 'tested' });
    for (const field of Object.keys(marks)) expect(later).not.toHaveProperty(field);
  });
});
